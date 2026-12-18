import { expect, test } from 'vite-plus/test'
import { barsToLayers, barsToMini, barsToNotes, type Bar } from '../src/index.ts'
import { expandMini, signature, type Onset } from './support/oracle.ts'
import { rng } from './support/rng.ts'

const G = 16

/** What bars mean, written by hand and not by the code under test. */
function expected(bars: Bar[], g = G): Onset[] {
  return bars
    .flatMap((bar, b) =>
      bar.flatMap((e) => e.ps.map((word) => ({ at: b + e.on / g, len: e.dur / g, word }))),
    )
    .toSorted((a, c) => a.at - c.at || a.word.localeCompare(c.word))
}

const roundTrip = (bars: Bar[], search?: Parameters<typeof barsToMini>[2], g = G) => {
  const text = barsToMini(bars, g, search)
  expect(signature(expandMini(text, bars.length)), text).toBe(signature(expected(bars, g)))
  return text
}

test('bars with nothing in them are rests', () => {
  expect(roundTrip([[], [], []])).toBe('[~!3]/3')
})

test('one bar needs no division', () => {
  expect(barsToMini([[{ on: 0, dur: 16, ps: ['c4'] }]], G)).toBe('[c4]')
})

test('voices that overlap are strings of their own, each over all the bars', () => {
  const bars: Bar[] = [
    [
      { on: 0, dur: 8, ps: ['c3'] },
      { on: 4, dur: 8, ps: ['e4'] },
    ],
    [{ on: 0, dur: 4, ps: ['g4'] }],
  ]
  const layers = barsToLayers(bars, G)
  expect(layers).toHaveLength(2)
  for (const layer of layers) expect(layer).toMatch(/^\[.*\]\/2$/)
  // an array of them is the pattern with commas, which is what the runtime makes of it
  expect(barsToMini(bars, G)).toBe(layers.join(', '))
  expect(barsToLayers([[{ on: 0, dur: 4, ps: ['c4'] }]], G)).toHaveLength(1)
  expect(barsToLayers([[], []], G)).toHaveLength(1)
})

test('a chord is one step with commas', () => {
  const text = roundTrip([[{ on: 0, dur: 4, ps: ['c4', 'e4'] }]])
  expect(text).toContain('[c4,e4]')
})

test('notes that overlap go to two layers', () => {
  const text = roundTrip([
    [
      { on: 0, dur: 8, ps: ['c3'] },
      { on: 4, dur: 8, ps: ['e4'] },
    ],
  ])
  expect(text).toContain(',')
})

test('a bar that is one note four times is a group, not four bars', () => {
  const bar: Bar = [0, 4, 8, 12].map((on) => ({ on, dur: 4, ps: ['g2'] }))
  const text = roundTrip([bar, bar])
  expect(text).toContain('[g2!4]')
})

test('equal bars are written once', () => {
  const a: Bar = [
    { on: 0, dur: 2, ps: ['c4'] },
    { on: 2, dur: 6, ps: ['e4'] },
  ]
  const b: Bar = [{ on: 4, dur: 4, ps: ['g4'] }]
  const text = roundTrip([a, a, a, b])
  expect(text).toContain('!3')
})

test('a rest bar first, as a pickup leaves it', () => {
  roundTrip([[], [{ on: 0, dur: 4, ps: ['c4'] }], [{ on: 0, dur: 4, ps: ['c4'] }]])
})

test('other grids: 12 slots', () => {
  roundTrip(
    [
      [
        { on: 0, dur: 3, ps: ['c4'] },
        { on: 3, dur: 9, ps: ['d4'] },
      ],
    ],
    undefined,
    12,
  )
})

test('barsToNotes gives ticks for scoring', () => {
  const bars: Bar[] = [[], [{ on: 4, dur: 4, ps: ['c4', 'e4'] }]]
  expect(barsToNotes(bars, G, 96)).toEqual([
    { on: 96 + 24, p: 'c4' },
    { on: 96 + 24, p: 'e4' },
  ])
})

function randomBars(r: () => number): Bar[] {
  const pitches = ['c3', 'e3', 'g3', 'c4', 'd#4', 'f#4']
  const pattern = () => {
    const taken = new Set<string>()
    const events = new Map<string, Bar[number]>()
    for (let k = Math.floor(r() * 7); k > 0; k--) {
      const on = Math.floor(r() * G)
      const dur = 1 + Math.floor(r() * (G - on))
      const p = pitches[Math.floor(r() * pitches.length)]!
      if (taken.has(`${on}|${p}`)) continue
      taken.add(`${on}|${p}`)
      const key = `${on}|${dur}`
      if (!events.has(key)) events.set(key, { on, dur, ps: [] })
      events.get(key)!.ps.push(p)
    }
    return [...events.values()]
      .map((e) => ({ ...e, ps: e.ps.toSorted() }))
      .toSorted((a, b) => a.on - b.on || (a.ps[0]! < b.ps[0]! ? -1 : 1) || a.dur - b.dur)
  }
  const pool = [pattern(), pattern(), pattern()]
  return Array.from({ length: 4 + Math.floor(r() * 37) }, () => pool[Math.floor(r() * 3)]!)
}

test('property: every search writes what the bars mean', () => {
  const r = rng(9)
  for (let i = 0; i < 100; i++) {
    const bars = randomBars(r)
    const exact = roundTrip(bars, { inner: 'exact', top: 'exact' })
    const greedy = roundTrip(bars, { inner: 'greedy', top: 'greedy' })
    const none = roundTrip(bars, { inner: 'none', top: 'none' })
    expect(exact.length).toBeLessThanOrEqual(greedy.length)
    expect(greedy.length).toBeLessThanOrEqual(none.length)
  }
})
