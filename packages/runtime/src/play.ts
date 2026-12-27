// Patterns of instruments, with their notes: `play("[kick <hats snare>]*2", { … })`.
import { mini, noteToMidi, type Pattern } from '@liminal-hq/undertone'
import { Clip, Clock, type ClipOptions, type Onset, type TimeSource } from './clock.ts'
import type { Transport } from '@wada-wada/transport'
import { argumentsFor, rolesOf } from './roles.ts'

/** A function that plays a note. See `doc/concept/instruments.md`. */
export type Instrument = (...args: never[]) => unknown

/** What a word of a pattern stands for: an instrument, and its note if it has one. */
export interface Event {
  /** Missing when the pattern is not connected to any: the event is silent. */
  instrument?: Instrument
  /** MIDI note number. */
  note?: number
  /** The word, for messages. */
  word: string
  /**
   * The note that wada-wada sends on to a keyboard, a monitor or MIDI out. The instrument
   * never sees it. The note of the word, or for a map of instruments the n-th word of the
   * map, counted up from `SENT_FROM`.
   */
  sent?: number
}

/** The note that the first word of a map of instruments is sent as: C1. */
export const SENT_FROM = 24

/** `"c3"`, `"f#4"`, `"bb2"`, or a MIDI number such as `"60"`. */
function noteOf(word: string): number {
  return /^-?\d+(\.\d+)?$/.test(word) ? Number(word) : noteToMidi(word)
}

/** A pattern as text, or voices that play at once: `['c3 e3', 'g2']` is `'c3 e3, g2'`. */
export type Source = string | string[]

/** The text of a source: voices are parallel, which is what a comma is in mini-notation. */
export function sourceText(source: Source): string {
  if (typeof source === 'string') return source
  if (!Array.isArray(source) || source.some((voice) => typeof voice !== 'string'))
    throw new TypeError('a pattern is a string, or an array of strings: voices that play at once')
  if (!source.length) throw new Error('a pattern needs at least one voice')
  return source.join(', ')
}

/**
 * Parses mini-notation. With a map of names, each word is the name of an instrument:
 * `"[kick <hats snare>]*2"`. With one instrument, each word is a note: `"c3 e3 [g3 b3]"`.
 * With `null`, nothing is connected, and the pattern keeps its time and plays nothing.
 * A word of a map that has no instrument, or `null` or `undefined` for one, is a rest that
 * keeps the word: a map may be filled in as it goes.
 */
export function pattern(
  source: Source,
  voices: Instrument | Record<string, Instrument | null | undefined> | null | undefined,
): Pattern<Event> {
  source = sourceText(source)
  if (voices == null) return mini(source, (word): Event => ({ word }))
  if (typeof voices === 'function')
    return mini(source, (word): Event => {
      const note = noteOf(word)
      return { instrument: voices, note, word, sent: note }
    })
  // keys of an object stay in the order they were written, except whole numbers
  const words = Object.keys(voices)
  return mini(source, (word): Event => {
    const instrument = Object.hasOwn(voices, word) ? voices[word] : undefined
    const at = words.indexOf(word)
    return instrument
      ? { instrument, word, sent: SENT_FROM + at }
      : { word, ...(at < 0 ? {} : { sent: SENT_FROM + at }) }
  })
}

/**
 * Plays an event: calls the instrument with the arguments its roles ask for, and
 * releases a voice it returns when the event ends. The note is told its own
 * length, so a gate works the same from a pattern as from a key.
 */
export function playEvent({ value, time, length }: Onset<Event>) {
  const { instrument, note } = value
  if (!instrument) return
  const args = argumentsFor(rolesOf(instrument), time, { note, duration: length })
  try {
    const voice = (instrument as (...args: unknown[]) => unknown)(...args) as
      | { release?: (time: number) => unknown }
      | undefined
    if (typeof voice?.release === 'function') void voice.release(time + length)
  } catch (error) {
    // one note that fails must not stop the others
    ;(globalThis.reportError ?? console.error)(error)
  }
}

export interface PlayOptions extends Omit<ClipOptions<Event>, 'trigger'> {
  /** The clock to run on. Clips on one clock start and stop together on its cycles. */
  clock?: Clock
  /** Without a clock, a clock for this context is made, and shared with other clips. */
  ctx?: TimeSource
  /** The tempo of the clock that is made for `ctx`, in cycles per second. */
  cps?: number
  /**
   * A transport to follow, instead of a clock: the clip plays in its bars, while it plays, and a clock is made for it, and shared with the
   * other clips that follow it.
   */
  transport?: Transport
}

/** What wada-wada puts in `globalThis.__w` for the runtime to call. Without it, nothing happens. */
interface Hooks {
  clip?: (clip: Clip<Event>) => void
  /** An event is made, a moment before its time. `time` is in seconds of the audio clock. */
  note?: (
    clip: Clip<Event>,
    event: { note: number; time: number; length: number; instrument?: Instrument },
  ) => void
}

const clocks = new WeakMap<TimeSource, Clock>()
const transportClocks = new WeakMap<Transport, Clock>()

/** A pattern of events as a clip, which starts by itself unless `autostart` is `false`. */
export function clip(events: Pattern<Event>, options: PlayOptions = {}): Clip<Event> {
  let { clock } = options
  if (!clock && options.transport) {
    clock =
      transportClocks.get(options.transport) ??
      new Clock(options.transport.context, { transport: options.transport })
    transportClocks.set(options.transport, clock)
  }
  if (!clock) {
    if (!options.ctx) throw new Error('give a clock, or a ctx to make one')
    clock = clocks.get(options.ctx) ?? new Clock(options.ctx, { cps: options.cps })
    clocks.set(options.ctx, clock)
  }
  const w = (globalThis as { __w?: Hooks }).__w
  const made: Clip<Event> = new Clip(clock, events, {
    ...options,
    trigger(onset) {
      playEvent(onset)
      // wada-wada shows the note, and sends it where the clip is connected to
      const { sent } = onset.value
      if (sent !== undefined)
        w?.note?.(made, {
          note: sent,
          time: onset.time,
          length: onset.length,
          instrument: onset.value.instrument,
        })
    },
  })
  // wada-wada lists the clips, so they can be started and stopped from its UI
  w?.clip?.(made)
  return made
}

/** Parses a pattern and starts it as a clip: `play("kick ~ snare ~", { kick, snare }, { clock })`. */
export function play(
  source: Source,
  voices: Instrument | Record<string, Instrument | null | undefined> | null | undefined,
  options?: PlayOptions,
): Clip<Event> {
  return clip(pattern(source, voices), { name: sourceText(source), ...options })
}
