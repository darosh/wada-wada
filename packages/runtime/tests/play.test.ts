import { expect, test } from 'vite-plus/test'
import { Fraction } from '@liminal-hq/undertone'
import { clip, Clock, pattern, play, type Instrument } from '../src/index.ts'

/** What a pattern plays in two cycles, as `time:word`, in order. */
const events = (p: ReturnType<typeof pattern>) =>
  p
    .query({ begin: new Fraction(0), end: new Fraction(2) })
    .map((h) => `${h.whole!.begin.toNumber()}:${h.value.word}`)
    .toSorted()

/** The words a pattern plays in its first cycle. */
const words = (source: string | string[]) =>
  pattern(source, null)
    .query({ begin: new Fraction(0), end: new Fraction(1) })
    .map((h) => h.value.word)

/** A context whose time is moved by hand, and a clock that is ticked by hand. */
function setup(cps = 0.5) {
  const ctx = { currentTime: 10 }
  const clock = new Clock(ctx, { cps, timer: () => () => {} })
  clock.start()
  /** Runs the clock, as a timer would, until `ctx.currentTime` is `until`. */
  const advance = (until: number) => {
    for (; ctx.currentTime < until - 1e-9; ctx.currentTime += 0.025) clock.tick()
    ctx.currentTime = until
    clock.tick()
  }
  return { ctx, clock, advance }
}

/** Voices that write down when they were played, and what they were told. */
function voices(log: [string, number][], names: string[]) {
  return Object.fromEntries(
    names.map((name) => [name, ((time: number) => void log.push([name, time])) as Instrument]),
  )
}

const round = (log: [string, number][]) => log.map(([n, t]) => [n, Number(t.toFixed(4))])

test('[kick <hats snare>]*2 plays at exact times, on the audio clock', () => {
  const { clock, advance } = setup()
  const log: [string, number][] = []
  play('[kick <hats snare>]*2', voices(log, ['kick', 'hats', 'snare']), { clock })
  advance(14.2)
  // cycles of 2 s from 10.05, four events each
  expect(round(log)).toEqual([
    ['kick', 10.05],
    ['hats', 10.55],
    ['kick', 11.05],
    ['snare', 11.55],
    ['kick', 12.05],
    ['hats', 12.55],
    ['kick', 13.05],
    ['snare', 13.55],
    ['kick', 14.05],
  ])
})

test('a tempo change takes effect without skipping or repeating', () => {
  const { clock, advance } = setup(1)
  const log: [string, number][] = []
  play('hit*4', voices(log, ['hit']), { clock })
  advance(11.3)
  clock.cps = 2
  advance(13)
  const times = log.map(([, t]) => t)
  const gaps = times.slice(1).map((t, i) => t - times[i]!)
  // 0.25 s apart at first and 0.125 s apart at the end. Only the one gap across the
  // change is in between, as it is made of both.
  const odd = gaps.filter((g) => Math.abs(g - 0.25) > 1e-6 && Math.abs(g - 0.125) > 1e-6)
  expect(odd).toHaveLength(1)
  expect(odd[0]).toBeGreaterThan(0.125)
  expect(odd[0]).toBeLessThan(0.25)
  expect(Math.abs(gaps.at(-1)! - 0.125)).toBeLessThan(1e-6)
  expect(Math.abs(gaps[0]! - 0.25)).toBeLessThan(1e-6)
  expect(new Set(times.map((t) => t.toFixed(6))).size).toBe(times.length)
})

test('a clip starts on the next cycle of the clock, and stops on one', () => {
  const { clock, advance } = setup(1)
  const drums: [string, number][] = []
  const bass: [string, number][] = []
  play('hit', voices(drums, ['hit']), { clock })
  const late = play('hit*2', voices(bass, ['hit']), { clock, autostart: false })
  advance(11.4)
  expect(late.state).toBe('stopped')
  late.start()
  expect(late.state).toBe('queued')
  advance(13.6)
  // cycles start at 10.05: the clip waited for the one at 12.05
  expect(round(bass)).toEqual([
    ['hit', 12.05],
    ['hit', 12.55],
    ['hit', 13.05],
    ['hit', 13.55],
  ])
  expect(late.state).toBe('playing')
  late.stop()
  expect(late.state).toBe('stopping')
  advance(15.5)
  expect(late.state).toBe('stopped')
  expect(round(bass).at(-1)).toEqual(['hit', 13.55]) // the one at 14.05 was not made
  // the other went on all the time
  expect(drums).toHaveLength(6)
})

test('quantize 0 starts at once, and a stopped clip can start again from its first cycle', () => {
  const { clock, advance } = setup(1)
  const log: [string, number][] = []
  const clipped = play('<a b>', voices(log, ['a', 'b']), { clock, quantize: 0, autostart: false })
  advance(10.5)
  clipped.start()
  advance(11.5)
  clipped.stop()
  advance(12.5)
  clipped.start()
  advance(13.5)
  expect(log.map(([n]) => n)).toEqual(['a', 'a'])
})

test('a voice with release is let go at the end of its event, and is told its length', () => {
  const { clock, advance } = setup(1)
  const calls: unknown[] = []
  const hold = (time: number, note: number, duration: number) => {
    calls.push(['on', Number(time.toFixed(4)), note, duration])
    return { release: (when: number) => calls.push(['off', Number(when.toFixed(4))]) }
  }
  play('c4 [e4 g4]@3 ~', hold, { clock })
  advance(11.2)
  // a cycle of 1 s in fifths: c4 one, e4 and g4 sharing three, a rest
  expect(calls.slice(0, 6)).toEqual([
    ['on', 10.05, 60, 0.2],
    ['off', 10.25],
    ['on', 10.25, 64, 0.3],
    ['off', 10.55],
    ['on', 10.55, 67, 0.3],
    ['off', 10.85],
  ])
  // the next cycle is already made, as far as the lookahead reaches
  expect(calls[6]).toEqual(['on', 11.05, 60, 0.2])
})

test('a late timer does not make a burst of old notes, and a failing note does not stop others', () => {
  const { ctx, clock, advance } = setup(1)
  const log: [string, number][] = []
  const errors: unknown[] = []
  const original = globalThis.reportError
  globalThis.reportError = (e) => void errors.push(e)
  try {
    const bad = (() => {
      throw new Error('no')
    }) as Instrument
    play('hit bad', { ...voices(log, ['hit']), bad }, { clock })
    advance(10.2)
    ctx.currentTime = 20 // the tab was asleep
    clock.tick()
    advance(20.6)
    expect(errors).toHaveLength(1) // the one after the sleep
    expect(log.every(([, t]) => t >= 19.9 || t < 10.6)).toBe(true)
    expect(log.length).toBeLessThan(5)
  } finally {
    globalThis.reportError = original
  }
})

test('unknown names and notes are refused when parsing', () => {
  expect(() => pattern('c9x', () => {})).toThrow()
  expect(() => clip(pattern('a', voices([], ['a'])))).toThrow('clock')
  expect(() => (new Clock({ currentTime: 0 }).cps = 0)).toThrow()
})

test('without a clock, one is made for the context and shared', () => {
  const ctx = { currentTime: 0 }
  const a = play('x', voices([], ['x']), { ctx, autostart: false })
  const b = play('x', voices([], ['x']), { ctx, autostart: false })
  expect(a.clock).toBe(b.clock)
})

test('a sequence with no instruments keeps its time and plays nothing', () => {
  const { clock, advance } = setup()
  expect(() => pattern('kick c3 [a b]', null)).not.toThrow()
  const made = play('kick ~ snare', null, { clock })
  advance(14)
  expect(made.state).toBe('playing')
})

test('the hook of wada-wada is told the notes: a map counts up from C1, one instrument sends its notes', () => {
  const told: { note: number; time: number; length: number }[] = []
  const g = globalThis as { __w?: unknown }
  g.__w = { note: (_: unknown, e: (typeof told)[number]) => told.push(e) }
  try {
    const { clock, advance } = setup()
    play('kick hats', voices([], ['kick', 'hats']), { clock })
    play('c3 e3', (() => {}) as Instrument, { clock })
    advance(11.5)
    expect(told.map((e) => e.note).toSorted((a, b) => a - b)).toEqual([24, 25, 48, 52])
    expect(told[0]!.time).toBeCloseTo(10.05, 4)
    expect(told[0]!.length).toBeCloseTo(1, 4)
  } finally {
    delete g.__w
  }
})

test('an array of strings is parallel voices: the same as commas', () => {
  const { clock, advance } = setup()
  const log: [string, number][] = []
  const v = voices(log, ['kick', 'hats'])
  const clip = play(['kick ~', 'hats hats'], v, { clock })
  // the name is the voices as one pattern
  expect(clip.name).toBe('kick ~, hats hats')
  advance(12.2)
  expect(round(log)).toEqual([
    ['kick', 10.05],
    ['hats', 10.05],
    ['hats', 11.05],
    ['kick', 12.05],
    ['hats', 12.05],
  ])
  expect(events(pattern(['a b', 'c'], null))).toEqual(events(pattern('a b, c', null)))
})

test('an array of one string is that string, and other arrays are refused', () => {
  expect(words(['a b'])).toEqual(words('a b'))
  expect(() => pattern([], null)).toThrow('at least one voice')
  expect(() => pattern(['a', 3 as unknown as string], null)).toThrow('strings')
})

test('a word with no instrument, or null for one, is a rest that keeps its time', () => {
  const { clock, advance } = setup()
  const log: [string, number][] = []
  const v = voices(log, ['kick'])
  // `snare` is not in the map, `hat` is there with nothing, and neither throws
  play('kick snare kick hat', { ...v, hat: null, tom: undefined }, { clock })
  advance(11.2)
  expect(round(log)).toEqual([
    ['kick', 10.05],
    ['kick', 11.05],
  ])
  const words = pattern('kick snare hat', { ...v, hat: null })
    .query({ begin: new Fraction(0), end: new Fraction(1) })
    .map((h) => [h.value.word, h.value.instrument !== undefined])
  expect(words).toEqual([
    ['kick', true],
    ['snare', false],
    ['hat', false],
  ])
})

test('timeOfCycle is the time that a cycle begins at, at the tempo of now, and the next whole cycle is where a clip begins', () => {
  const { clock, advance } = setup(2)
  // cycles count from 10.05, and last half a second
  expect(clock.timeOfCycle(0)).toBeCloseTo(10.05, 6)
  expect(clock.timeOfCycle(3)).toBeCloseTo(11.55, 6)
  expect(clock.cycle).toBe(0)
  advance(10.4)
  // the windows up to the lookahead are made, so the next cycle that is not made yet is a whole one later
  const next = Math.ceil(clock.cycle - 1e-9)
  expect(next).toBeGreaterThanOrEqual(1)
  expect(clock.timeOfCycle(next)).toBeGreaterThan(10.4)
})
