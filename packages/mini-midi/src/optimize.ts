// The shortest pattern for a clip that still has the notes: of the grids and the thresholds of
// the vote, the shortest result whose F1 against what was played is at least the fidelity.
import { barsToLayers, barsToNotes, type Search } from './emit.ts'
import { TICKS_PER_QUARTER, type BarClip } from './meter.ts'
import { quantize } from './quantize.ts'
import { score, voteBars } from './vote.ts'

const SLOTS_PER_QUARTER = [3, 4, 6]
const THRESHOLDS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]

/** Calls of `step` for one clip. */
export const WORK_UNITS = SLOTS_PER_QUARTER.length * THRESHOLDS.length

/** Above this many bars the repeats of bars are found by the fast search. */
export const EXACT_BARS = 400

/** Notes this short (ticks) are ghosts: not counted as notes that should be there. */
const GHOST = 3
/** Ticks of tolerance when comparing to what was played: half a 16th. */
const TOLERANCE = 6

export interface Optimized {
  /** The voices, one string each, that play at once. */
  layers: string[]
  /** The same as one string, with commas. */
  pattern: string
  /** Slots per bar of the grid that won. */
  g: number
  /** How different bars may be to be one, 0 for none. */
  tau: number
  /** F1 of the result against the notes of the clip, ghosts left out. */
  fidelity: number
  /** The search for repeats of bars: `greedy` for very long clips. */
  search: Search
}

/** The clip written without any thought: a 16th grid, lengths as played, no search for repeats. */
export function naivePattern(clip: BarClip, quarters: number): string {
  const g = 4 * quarters
  const bars = quantize(clip.notes, clip.bars, TICKS_PER_QUARTER * quarters, g)
  return barsToLayers(bars, g, { inner: 'none', top: 'none' }).join(', ')
}

export async function optimizeClip(
  clip: BarClip,
  quarters: number,
  { fidelity }: { fidelity: number },
  step?: () => Promise<void> | void,
): Promise<Optimized> {
  const ticksPerBar = TICKS_PER_QUARTER * quarters
  const reference = clip.notes.filter((n) => n.dur > GHOST)
  const search: Search = clip.bars > EXACT_BARS ? 'greedy' : 'exact'
  let best: Optimized | undefined
  let fallback: Optimized | undefined
  for (const perQuarter of SLOTS_PER_QUARTER) {
    const g = perQuarter * quarters
    const quantized = quantize(clip.notes, clip.bars, ticksPerBar, g, true)
    for (const tau of THRESHOLDS) {
      await step?.()
      const bars = tau === 0 ? quantized : voteBars(quantized, g, tau)
      const layers = barsToLayers(bars, g, { top: search })
      const pattern = layers.join(', ')
      const f1 = score(barsToNotes(bars, g, ticksPerBar), reference, TOLERANCE).f1
      const found: Optimized = { layers, pattern, g, tau, fidelity: f1, search }
      if (f1 >= fidelity && (!best || pattern.length < best.pattern.length)) best = found
      if (
        !fallback ||
        f1 > fallback.fidelity ||
        (f1 === fallback.fidelity && pattern.length < fallback.pattern.length)
      )
        fallback = found
    }
  }
  const result = best ?? fallback!
  return result
}
