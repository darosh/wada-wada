// How strongly a link glows, from 0 to 1, for the peak of what runs through it.
import type { EdgeKind } from '@wada-wada/graph'

/** How long a level takes to fall to about a third, in ms. */
const FALL = 150

/** Audio peaks are near 1, modulation can be in the hundreds. Events carry no signal. */
export function level(peak: number, kind: EdgeKind) {
  if (!Number.isFinite(peak) || peak < 0 || kind === 'event' || kind === 'tip') return 0
  const scaled = kind === 'audio' ? Math.log10(1 + 9 * peak) : Math.log10(1 + peak) / 3
  return Math.min(1, scaled)
}

/** The level `ms` after `previous`, on its way to `target`. */
export const smooth = (previous: number, target: number, ms: number) =>
  target >= previous ? target : target + (previous - target) * Math.exp(-ms / FALL)
