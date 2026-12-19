// The meter of a file, its tempo, and notes in the units of the rest of the package:
// 24 ticks to a quarter note, so a 16th is 6 ticks, and a bar is one cycle.
import type { MidiData } from './read.ts'

export const TICKS_PER_QUARTER = 24

export interface Meter {
  /** As written on a score: `4/4`. */
  signature: string
  /** Quarter notes in a bar: 4 for 4/4, 3 for 3/4 and 6/8. */
  quarters: number
  /** File ticks to add so that the first full bar begins at a multiple of the bar. */
  shift: number
  bpm: number
  /** Cycles (bars) per second. */
  cps: number
  /** Tempo events after the first, which is the only one used. */
  tempoChanges: number
}

/** A note in ticks of 1/24 quarter, counted from the start of the first bar. `p` is `c#4`. */
export interface Note {
  on: number
  dur: number
  p: string
}

export interface BarClip {
  name: string
  channel: number
  notes: Note[]
  bars: number
}

const NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b']

/** 60 is `c4`. */
export const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`

const endOf = (data: MidiData) =>
  Math.max(0, ...data.clips.flatMap((clip) => clip.notes.map((n) => n.end)))

export function meterOf(data: MidiData): Meter {
  const end = endOf(data)
  const sorted = data.signatures.toSorted((a, b) => a.tick - b.tick)
  // spans of a signature, the first one reaches back to the start
  const spans: { tick: number; length: number; numerator: number; denominator: number }[] = []
  const first = sorted[0]
  if (!first || first.tick > 0)
    spans.push({
      tick: 0,
      numerator: 4,
      denominator: 4,
      length: Math.min(first?.tick ?? end, end),
    })
  for (const [i, sig] of sorted.entries()) {
    const next = sorted[i + 1]?.tick ?? Math.max(end, sig.tick)
    spans.push({ ...sig, length: Math.max(0, next - sig.tick) })
  }
  let best = spans[0]!
  for (const span of spans) if (span.length > best.length) best = span
  const quarters = (best.numerator * 4) / best.denominator
  const barTicks = quarters * data.ticksPerBeat
  const shift = (barTicks - (best.tick % barTicks)) % barTicks
  const microseconds =
    data.tempos.toSorted((a, b) => a.tick - b.tick)[0]?.microsecondsPerBeat ?? 500000
  const bpm = 60e6 / microseconds
  return {
    signature: `${best.numerator}/${best.denominator}`,
    quarters,
    shift,
    bpm,
    cps: bpm / 60 / quarters,
    tempoChanges: Math.max(0, data.tempos.length - 1),
  }
}

export function toBarClips(data: MidiData, meter: Meter): BarClip[] {
  const ticksPerBar = TICKS_PER_QUARTER * meter.quarters
  const scale = TICKS_PER_QUARTER / data.ticksPerBeat
  const names = data.clips.map(
    (clip) =>
      clip.name.trim() ||
      (clip.channel === 9 ? 'drums (ch 10)' : `track ${clip.track + 1} ch ${clip.channel + 1}`),
  )
  return data.clips.map((clip, i) => {
    const notes = clip.notes.map((n) => ({
      on: Math.round((n.start + meter.shift) * scale),
      dur: Math.max(1, Math.round((n.end - n.start) * scale)),
      p: noteName(n.midi),
    }))
    const end = Math.max(1, ...notes.map((n) => n.on + n.dur))
    // two clips with one track name are told apart by their channel
    const shared = names.filter((name) => name === names[i]).length > 1
    return {
      name: shared ? `${names[i]} ch ${clip.channel + 1}` : names[i]!,
      channel: clip.channel,
      notes,
      bars: Math.ceil(end / ticksPerBar),
    }
  })
}
