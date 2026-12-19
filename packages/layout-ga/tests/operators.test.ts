import { expect, test } from 'vite-plus/test'
import { resolve } from '../src/config.ts'
import { cross, fromSeed, mutate, scatter } from '../src/operators.ts'
import { occupancy, prepare, type Individual, type Problem } from '../src/problem.ts'
import { createRng } from '../src/rng.ts'
import { chain } from './helpers.ts'

const config = resolve()
const noOverlap = (p: ReturnType<typeof prepare>, ind: Individual) =>
  occupancy(p, ind).size === p.width.reduce((a, b) => a + b, 0)

const wide: Problem = {
  ...chain(9),
  nodes: chain(9).nodes.map((n, i) => (i % 4 === 0 ? { ...n, width: 2 } : n)),
}

test('mutants and crossings never put two nodes in one cell', () => {
  const p = prepare(wide)
  const rng = createRng(3)
  let a = scatter(p, rng)
  let b = scatter(p, rng)
  for (let k = 0; k < 300; k++) {
    a = mutate(p, a, rng, config)
    b = mutate(p, b, rng, config)
    expect(noOverlap(p, a)).toBe(true)
    const child = cross(p, a, b, rng)
    expect(noOverlap(p, child)).toBe(true)
    expect(child.q.every((q) => Number.isFinite(q))).toBe(true)
  }
})

test('a mutant differs from its parent, which is left as it was', () => {
  const p = prepare(chain(6))
  const rng = createRng(1)
  const parent = scatter(p, rng)
  const copy = JSON.stringify(parent)
  const child = mutate(p, parent, rng, config)
  expect(JSON.stringify(parent)).toBe(copy)
  expect(JSON.stringify(child)).not.toBe(copy)
})

test('fixed nodes are never moved', () => {
  const problem: Problem = {
    ...chain(6),
    nodes: chain(6).nodes.map((n, i) => (i < 2 ? { ...n, fixed: true, at: [i * 3, 0] } : n)),
  }
  const p = prepare(problem)
  const rng = createRng(5)
  let a = scatter(p, rng)
  let b = scatter(p, rng)
  for (let k = 0; k < 100; k++) {
    a = mutate(p, a, rng, config)
    b = mutate(p, b, rng, config)
    const child = cross(p, a, b, rng)
    for (const ind of [a, b, child]) {
      expect([ind.q[0], ind.r[0], ind.q[1], ind.r[1]]).toEqual([0, 0, 3, 0])
      expect(noOverlap(p, ind)).toBe(true)
    }
  }
})

test('a child has the nodes of one parent near a spot where that parent has them', () => {
  const p = prepare(chain(10))
  const rng = createRng(2)
  const a = fromSeed(
    p,
    Object.fromEntries(p.ids.map((id, i) => [id, [i, 0] as [number, number]])),
    rng,
  )
  const b = fromSeed(
    p,
    Object.fromEntries(p.ids.map((id, i) => [id, [0, i] as [number, number]])),
    rng,
  )
  const child = cross(p, a, b, rng)
  const kept = a.q.filter((q, i) => q === child.q[i] && a.r[i] === child.r[i]).length
  // at least the third that was taken
  expect(kept).toBeGreaterThanOrEqual(3)
})

test('the nodes of a seed that do not fit go to the nearest hole', () => {
  const p = prepare(chain(2))
  const ind = fromSeed(p, { n0: [0, 0], n1: [0, 0] }, createRng(1))
  expect(noOverlap(p, ind)).toBe(true)
})
