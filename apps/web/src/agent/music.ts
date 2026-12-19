// What an agent can do with notes and MIDI files: turn notes into short mini-notation, and
// write a MIDI file as clips. The work is that of `@wada-wada/mini-midi`.
import {
  importMidi,
  MAX_BARS,
  MAX_BYTES,
  MidiError,
  noteName,
  optimizeClip,
  naivePattern,
  TICKS_PER_QUARTER,
  type BarClip,
  type ImportResult,
} from '@wada-wada/mini-midi'
import { fail, type Result } from './types.ts'

const MAX_NOTES = 20_000
const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/** `60`, or `"c4"`, `"f#3"`, `"Bb2"`, as a MIDI note; undefined when it is neither. */
export function midiOf(note: unknown): number | undefined {
  if (typeof note === 'number')
    return Number.isInteger(note) && note >= 0 && note <= 127 ? note : undefined
  if (typeof note !== 'string') return undefined
  const found = /^([a-g])(#|b)?(-?\d)$/i.exec(note.trim())
  if (!found) return undefined
  const midi =
    LETTERS[found[1]!.toLowerCase()]! +
    (found[2] === '#' ? 1 : found[2] === 'b' ? -1 : 0) +
    (Number(found[3]) + 1) * 12
  return midi >= 0 && midi <= 127 ? midi : undefined
}

export interface OptimizeInput {
  /** `at` and `length` are in quarter notes counted from the start of the first bar. */
  notes: { at: number; length: number; note: number | string }[]
  /** Quarter notes in a bar: 4 (the default) for 4/4, 3 for 3/4 and 6/8. Whole numbers. */
  quartersPerBar?: number
  /** How many bars. By default as many as the notes need. */
  bars?: number
  /** How much of the notes must stay, 0.5 to 1. Default 0.95. */
  fidelity?: number
}

export interface Optimized {
  /** The pattern, voices with commas: the text of `play` and `pattern`. */
  pattern: string
  /** The same as an array: one string for each voice, or just one string. */
  source: string | string[]
  bars: number
  /** A cycle is a bar, so a clock with this `cps` plays it at `bpm`: `bpm / 60 / quartersPerBar`. */
  quartersPerBar: number
  /** Share of the notes the pattern has, 0 to 1. */
  fidelity: number
  chars: { before: number; after: number }
}

/** The notes in ticks and names, and the tick where the last one ends. */
function convertNotes(
  notes: OptimizeInput['notes'],
): Result<{ converted: BarClip['notes']; end: number }> {
  const converted: BarClip['notes'] = []
  let end = 0
  for (const [i, n] of notes.entries()) {
    const midi = midiOf(n?.note)
    if (midi === undefined)
      return fail(
        'bad-input',
        `note ${i} is not a note`,
        'a MIDI number 0 to 127, or a name such as "c4", "f#3"',
      )
    if (!(n.at >= 0) || !(n.length > 0) || !Number.isFinite(n.at + n.length))
      return fail('bad-input', `note ${i} needs at >= 0 and length > 0, in quarter notes`)
    const on = Math.round(n.at * TICKS_PER_QUARTER)
    const dur = Math.max(1, Math.round(n.length * TICKS_PER_QUARTER))
    converted.push({ on, dur, p: noteName(midi) })
    end = Math.max(end, on + dur)
  }
  return { ok: true, converted, end }
}

/**
 * Notes in, the shortest mini-notation that plays them out: the grid is found, the bars that
 * nearly repeat are made to repeat, and repeats become `*`, `!`, `<>` and `[]*`.
 */
export async function optimize(input: OptimizeInput): Promise<Result<Optimized>> {
  const { notes, quartersPerBar = 4 } = input
  const fidelity = input.fidelity ?? 0.95
  if (!Array.isArray(notes) || !notes.length)
    return fail(
      'bad-input',
      'there are no notes',
      'notes: [{ at, length, note }], at and length in quarter notes',
    )
  if (notes.length > MAX_NOTES) return fail('too-big', `more than ${MAX_NOTES} notes`)
  if (!Number.isInteger(quartersPerBar) || quartersPerBar < 1 || quartersPerBar > 12)
    return fail('bad-input', 'quartersPerBar is a whole number from 1 to 12')
  if (!(fidelity >= 0.5 && fidelity <= 1)) return fail('bad-input', 'fidelity is from 0.5 to 1')
  const ticksPerBar = TICKS_PER_QUARTER * quartersPerBar
  const read = convertNotes(notes)
  if (!read.ok) return read
  const { converted, end } = read
  const bars = input.bars ?? Math.max(1, Math.ceil(end / ticksPerBar))
  if (!Number.isInteger(bars) || bars < 1 || bars > MAX_BARS)
    return fail('bad-input', `bars is a whole number from 1 to ${MAX_BARS}`)
  if (end > bars * ticksPerBar) return fail('bad-input', 'some notes end after the last bar')
  const clip: BarClip = { name: 'notes', channel: 0, notes: converted, bars }
  const found = await optimizeClip(clip, quartersPerBar, { fidelity })
  return {
    ok: true,
    pattern: found.pattern,
    source: found.layers.length === 1 ? found.layers[0]! : found.layers,
    bars,
    quartersPerBar,
    fidelity: Number(found.fidelity.toFixed(3)),
    chars: { before: naivePattern(clip, quartersPerBar).length, after: found.pattern.length },
  }
}

/** What an import tells: the clips with the size before and after, and what was left out. */
export interface Imported {
  bpm: number
  meter: string
  cps: number
  clips: {
    name: string
    notes: number
    bars: number
    chars: { before: number; after: number }
    fidelity: number
  }[]
  warnings: string[]
  dropped: string[]
}

/** Reads a MIDI file from base64 and finds the clips. Nothing is written yet. */
export async function readFile(
  base64: unknown,
  fidelity = 0.95,
): Promise<{ ok: true; result: ImportResult } | ReturnType<typeof fail>> {
  if (typeof base64 !== 'string' || !base64)
    return fail('bad-step', "'importMidi' needs 'base64', the bytes of the file")
  if (!(fidelity >= 0.5 && fidelity <= 1)) return fail('bad-step', 'fidelity is from 0.5 to 1')
  if (base64.length > Math.ceil((MAX_BYTES * 4) / 3) + 4)
    return fail('too-big', 'the file is larger than 2 MB')
  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(base64.replace(/^data:[^,]*,/, '')), (c) => c.charCodeAt(0))
  } catch {
    return fail('bad-step', 'base64 is not valid base64')
  }
  try {
    return { ok: true, result: await importMidi(bytes, { fidelity }) }
  } catch (error) {
    if (error instanceof MidiError) return fail('midi', error.message)
    return fail('exception', String(error))
  }
}

export const told = (r: ImportResult): Imported => ({
  bpm: r.bpm,
  meter: r.meter,
  cps: r.cps,
  clips: r.clips.map((c) => ({
    name: c.name,
    notes: c.notes,
    bars: c.bars,
    chars: c.chars,
    fidelity: Number(c.fidelity.toFixed(3)),
  })),
  warnings: r.warnings,
  dropped: r.dropped,
})
