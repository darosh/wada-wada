import { expect, test } from 'vite-plus/test'
import { score, voteBars, type Bar } from '../src/index.ts'

const A: Bar = [
  { on: 0, dur: 4, ps: ['c4'] },
  { on: 4, dur: 4, ps: ['e4'] },
  { on: 8, dur: 4, ps: ['g4'] },
]
const withGhost: Bar = [...A, { on: 13, dur: 1, ps: ['d4'] }]
const late: Bar = [{ on: 1, dur: 4, ps: ['c4'] }, ...A.slice(1)]

test('score: identical lists are 1', () => {
  const notes = [
    { on: 0, p: 'c4' },
    { on: 24, p: 'e4' },
  ]
  expect(score(notes, notes, 3).f1).toBe(1)
})

test('score: three ticks match with a tolerance of 3, four do not', () => {
  const ref = [{ on: 24, p: 'c4' }]
  expect(score([{ on: 27, p: 'c4' }], ref, 3).tp).toBe(1)
  expect(score([{ on: 28, p: 'c4' }], ref, 3).tp).toBe(0)
  expect(score([{ on: 24, p: 'd4' }], ref, 3)).toMatchObject({ tp: 0, fp: 1, fn: 1, f1: 0 })
})

test('score: a note is matched once', () => {
  const r = score(
    [
      { on: 24, p: 'c4' },
      { on: 25, p: 'c4' },
    ],
    [{ on: 24, p: 'c4' }],
    3,
  )
  expect([r.tp, r.fp, r.fn]).toEqual([1, 1, 0])
})

test('a ghost note and a late note vote away: four bars become the one that most had', () => {
  const out = voteBars([A, A, withGhost, late], 16, 0.3)
  expect(out).toEqual([A, A, A, A])
})

test('with a threshold of 0 a note that is not in the other bar keeps the bars apart', () => {
  const bars = [A, withGhost, A]
  expect(voteBars(bars, 16, 0)).toEqual(bars)
})

test('the tolerance of a slot joins a late note even at a threshold of 0', () => {
  expect(voteBars([A, A, late], 16, 0)).toEqual([A, A, A])
})

test('bars that are far apart are not mixed', () => {
  const B: Bar = [
    { on: 2, dur: 2, ps: ['a3'] },
    { on: 9, dur: 2, ps: ['b3'] },
  ]
  expect(voteBars([A, B, A, B], 16, 0.3)).toEqual([A, B, A, B])
})

test('an empty bar stays empty and does not pull notes into it', () => {
  expect(voteBars([A, [], A, []], 16, 0.7)).toEqual([A, [], A, []])
})

test('a single bar comes back as it is', () => {
  expect(voteBars([withGhost], 16, 0.7)).toEqual([withGhost])
})
