import { expect, test } from 'vite-plus/test'
import { measure, prepare, resolve } from '../src/index.ts'
import { chain } from './helpers.ts'

const config = resolve()
const measureOf = (problem: ReturnType<typeof chain>, at: Record<string, [number, number]>) => {
  const p = prepare(problem)
  return measure(p, { q: p.ids.map((id) => at[id]![0]), r: p.ids.map((id) => at[id]![1]) }, config)
}

test('a link between neighbours is free', () => {
  const m = measureOf(chain(2), { n0: [0, 0], n1: [1, 0] })
  expect(m.length).toBe(0)
  expect(m.overlap).toBe(0)
  expect(m.blocked).toBe(0)
})

test('a longer link costs more than a short one', () => {
  const short = measureOf(chain(2), { n0: [0, 0], n1: [2, 0] })
  const long = measureOf(chain(2), { n0: [0, 0], n1: [5, 0] })
  expect(long.length).toBeGreaterThan(short.length)
  expect(short.length).toBeGreaterThan(0)
})

test('links along one side overlap', () => {
  // n0 - n1 and n1 - n2 meet on the same side of n1's cell when n0 and n2 are in a line
  const problem = {
    nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
    edges: [
      { from: 'a', to: 'c' },
      { from: 'b', to: 'd' },
    ],
  }
  const apart = measureOf(problem, { a: [0, 0], c: [3, 0], b: [0, 3], d: [3, 3] })
  const along = measureOf(problem, { a: [0, 0], c: [3, 0], b: [1, 0], d: [4, 0] })
  expect(apart.overlap).toBe(0)
  expect(along.overlap).toBeGreaterThan(0)
})

test('a link through another node is counted', () => {
  const problem = {
    nodes: ['a', 'b', 'c'].map((id) => ({ id })),
    edges: [{ from: 'a', to: 'c' }],
  }
  expect(measureOf(problem, { a: [0, 0], b: [1, 0], c: [2, 0] }).blocked).toBe(1)
  expect(measureOf(problem, { a: [0, 0], b: [1, 1], c: [2, 0] }).blocked).toBe(0)
})

test('a box of the wanted shape is cheaper than a tall one', () => {
  const problem = { nodes: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}` })), edges: [] }
  const wide = Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [`n${i}`, [i % 4, Math.floor(i / 4)] as [number, number]]),
  )
  const tall = Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [`n${i}`, [0, i] as [number, number]]),
  )
  const [w, t] = [measureOf(problem, wide), measureOf(problem, tall)]
  expect(w.area).toBeLessThan(t.area)
  expect(w.shape).toBeLessThan(t.shape)
})

test('a group that is spread out costs more than one that is packed', () => {
  const problem = {
    nodes: ['a', 'b', 'c'].map((id) => ({ id })),
    edges: [],
    groups: [['a', 'b', 'c']],
  }
  const packed = measureOf(problem, { a: [0, 0], b: [1, 0], c: [0, 1] })
  const spread = measureOf(problem, { a: [0, 0], b: [4, 0], c: [0, 4] })
  expect(packed.compact).toBeLessThan(spread.compact)
})

test('a node alone far from the others is a gap, a near one is not', () => {
  const problem = { nodes: ['a', 'b', 'c'].map((id) => ({ id })), edges: [] }
  const near = measureOf(problem, { a: [0, 0], b: [1, 0], c: [3, 0] })
  const far = measureOf(problem, { a: [0, 0], b: [1, 0], c: [20, 0] })
  expect(near.gap).toBe(0)
  expect(far.gap).toBeGreaterThan(100)
})

test('with a detour weight the link goes round, and the way round is what is counted', () => {
  const problem = {
    nodes: ['a', 'b', 'c'].map((id) => ({ id })),
    edges: [{ from: 'a', to: 'c' }],
  }
  const at = { a: [0, 0], b: [1, 0], c: [2, 0] }
  const p = prepare(problem)
  const ind = { q: p.ids.map((id) => at[id as 'a'][0]), r: p.ids.map((id) => at[id as 'a'][1]) }
  const off = measure(p, ind, resolve({ weights: { detour: 0 } }))
  const on = measure(p, ind, resolve({ weights: { detour: 1 } }))
  expect(off.detour).toBe(0)
  expect(off.length).toBe(1)
  // one cell further round b, so one step more
  expect(on.detour).toBeGreaterThanOrEqual(1)
  expect(on.length).toBeGreaterThan(off.length)
})

test('a clear link has no detour', () => {
  const m = measureOf(chain(2), { n0: [0, 0], n1: [3, 0] })
  expect(m.detour).toBe(0)
})
