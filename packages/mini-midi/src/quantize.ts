// Notes into bars of events on a grid of slots.
import type { Note } from './meter.ts'

/** What starts in one slot with one length: a note, or a chord. `ps` are sorted. */
export interface Event {
  on: number
  dur: number
  ps: string[]
}

export type Bar = Event[]

export const barKey = (bar: Bar) => bar.map((e) => `${e.on}:${e.dur}:${e.ps.join('+')}`).join(',')

/** Lengths of a bar of 16 slots that sound like lengths somebody wrote. */
const SNAP = [1, 2, 3, 4, 6, 8, 12, 16]

/** The musical length nearest to `d` slots of a grid of `g`, by ratio. */
function snapDuration(d: number, g: number) {
  const set = [...new Set(SNAP.map((s) => Math.max(1, Math.round((s * g) / 16))))]
  let best = set[0]!
  for (const s of set) if (Math.abs(Math.log(s / d)) < Math.abs(Math.log(best / d))) best = s
  return best
}

/**
 * `g` slots to a bar of `ticksPerBar`. Onsets go to the nearest slot, lengths to the nearest
 * slot too (or musical length with `snap`) and are cut at the end of the bar.
 */
export function quantize(
  notes: Note[],
  bars: number,
  ticksPerBar: number,
  g: number,
  snap = false,
): Bar[] {
  const seen = new Map<string, { bar: number; on: number; dur: number; p: string }>()
  for (const note of notes) {
    const slot = Math.max(0, Math.min(bars * g - 1, Math.round((note.on * g) / ticksPerBar)))
    const bar = Math.floor(slot / g)
    const on = slot - bar * g
    let dur = Math.max(1, Math.round((note.dur * g) / ticksPerBar))
    if (snap) dur = snapDuration(dur, g)
    dur = Math.min(g - on, dur)
    const key = `${bar}|${on}|${note.p}`
    const old = seen.get(key)
    if (!old || old.dur < dur) seen.set(key, { bar, on, dur, p: note.p })
  }
  const out = Array.from({ length: bars }, () => new Map<string, Event>())
  for (const { bar, on, dur, p } of seen.values()) {
    const key = `${on}|${dur}`
    const events = out[bar]!
    if (!events.has(key)) events.set(key, { on, dur, ps: [] })
    events.get(key)!.ps.push(p)
  }
  return out.map((events) =>
    [...events.values()]
      .map((e) => ({ ...e, ps: e.ps.toSorted() }))
      .toSorted((a, b) => a.on - b.on || (a.ps[0]! < b.ps[0]! ? -1 : 1) || a.dur - b.dur),
  )
}
