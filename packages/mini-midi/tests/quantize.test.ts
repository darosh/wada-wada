import { expect, test } from 'vite-plus/test'
import { barKey, quantize } from '../src/index.ts'

// 4/4: a bar is 96 ticks, a 16-slot grid has slots of 6 ticks
const q = (notes: { on: number; dur: number; p: string }[], bars = 2, snap = false) =>
  quantize(notes, bars, 96, 16, snap)

test('a note goes to the nearest slot', () => {
  expect(q([{ on: 8, dur: 6, p: 'c4' }])[0]).toEqual([{ on: 1, dur: 1, ps: ['c4'] }])
  expect(q([{ on: 10, dur: 6, p: 'c4' }])[0]).toEqual([{ on: 2, dur: 1, ps: ['c4'] }])
})

test('a note moves into the next bar when it rounds there', () => {
  const bars = q([{ on: 95, dur: 6, p: 'c4' }])
  expect(bars[0]).toEqual([])
  expect(bars[1]).toEqual([{ on: 0, dur: 1, ps: ['c4'] }])
})

test('a length never crosses the end of its bar', () => {
  expect(q([{ on: 84, dur: 48, p: 'c4' }])[0]).toEqual([{ on: 14, dur: 2, ps: ['c4'] }])
})

test('the same pitch in the same slot keeps the longer note', () => {
  const [bar] = q([
    { on: 0, dur: 6, p: 'c4' },
    { on: 1, dur: 24, p: 'c4' },
  ])
  expect(bar).toEqual([{ on: 0, dur: 4, ps: ['c4'] }])
})

test('notes of one slot and one length are a chord with sorted pitches', () => {
  const [bar] = q([
    { on: 0, dur: 12, p: 'g4' },
    { on: 0, dur: 12, p: 'c4' },
    { on: 0, dur: 24, p: 'e4' },
  ])
  expect(bar).toEqual([
    { on: 0, dur: 2, ps: ['c4', 'g4'] },
    { on: 0, dur: 4, ps: ['e4'] },
  ])
})

test('snapping moves a length to the nearest musical one, in log scale', () => {
  const dur = (slots: number) => q([{ on: 0, dur: slots * 6, p: 'c4' }], 1, true)[0]![0]!.dur
  expect([1, 2, 3, 4, 5, 7, 9, 14].map(dur)).toEqual([1, 2, 3, 4, 6, 8, 8, 16])
})

test('a note in the last slot stays in the last bar, one past the end is pulled in', () => {
  const last = q([{ on: 191 - 6, dur: 6, p: 'c4' }])
  expect(last[1]).toEqual([{ on: 15, dur: 1, ps: ['c4'] }])
  const past = q([{ on: 500, dur: 6, p: 'c4' }])
  expect(past[1]).toEqual([{ on: 15, dur: 1, ps: ['c4'] }])
})

test('a 12-slot grid on a 3/4 bar of 72 ticks', () => {
  expect(quantize([{ on: 12, dur: 6, p: 'c4' }], 1, 72, 12)[0]).toEqual([
    { on: 2, dur: 1, ps: ['c4'] },
  ])
})

test('equal bars have equal keys', () => {
  const bars = q([
    { on: 0, dur: 6, p: 'c4' },
    { on: 96, dur: 6, p: 'c4' },
  ])
  expect(barKey(bars[0]!)).toBe(barKey(bars[1]!))
  expect(barKey([])).toBe('')
})
