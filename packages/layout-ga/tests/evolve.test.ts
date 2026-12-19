import { expect, test } from 'vite-plus/test'
import { evolve, prepare, type Layout, type Problem } from '../src/index.ts'
import { chain, chains } from './helpers.ts'

const run = (problem: Problem, ga = {}) => {
  const evolution = evolve(problem, { ga: { generations: 60, stall: 60, population: 40, ...ga } })
  let last
  while (!evolution.done) last = evolution.step()
  return last!
}

const overlaps = (problem: Problem, { cells }: Layout) => {
  const widths = new Map(problem.nodes.map((n) => [n.id, n.width ?? 1]))
  const seen = new Set<string>()
  for (const [id, [q, r]] of Object.entries(cells))
    for (let k = 0; k < widths.get(id)!; k++) {
      const key = `${q + k},${r}`
      if (seen.has(key)) return true
      seen.add(key)
    }
  return false
}

test('a chain ends up in a row of neighbours', () => {
  const problem = chain(6)
  const { overall } = run(problem)
  const p = prepare(problem)
  expect(overlaps(problem, overall)).toBe(false)
  // every link between neighbours: the cost has no length
  const cells = overall.cells
  for (const [a, b] of p.edges) {
    const [aq, ar] = cells[p.ids[a]!]!
    const [bq, br] = cells[p.ids[b]!]!
    const d = (Math.abs(aq - bq) + Math.abs(ar - br) + Math.abs(aq + ar - bq - br)) / 2
    expect(d).toBe(1)
  }
})

test('the best never gets worse, and is the one that is reported last', () => {
  const evolution = evolve(chains(3, 4), { ga: { population: 30, generations: 40, stall: 40 } })
  let before = evolution.overall().cost
  while (!evolution.done) {
    const g = evolution.step()
    expect(g.overall.cost).toBeLessThanOrEqual(before)
    expect(g.best.cost).toBeGreaterThanOrEqual(g.overall.cost)
    before = g.overall.cost
  }
})

test('the same seed gives the same layout', () => {
  const a = run(chains(2, 5), { seed: 7 })
  const b = run(chains(2, 5), { seed: 7 })
  expect(a.overall).toEqual(b.overall)
})

test('it does better than where it began', () => {
  const problem = chains(3, 5)
  const scrambled = Object.fromEntries(
    problem.nodes.map((n, i) => [n.id, [(i * 7) % 11, (i * 5) % 9] as [number, number]]),
  )
  const evolution = evolve(
    { ...problem, seeds: [scrambled] },
    { ga: { generations: 80, stall: 80 } },
  )
  const start = evolution.overall().cost
  while (!evolution.done) evolution.step()
  expect(evolution.overall().cost).toBeLessThan(start)
})

test('fixed nodes stay, and nothing overlaps them', () => {
  const problem: Problem = {
    ...chain(7),
    nodes: chain(7).nodes.map((n, i) => (i === 3 ? { ...n, fixed: true, at: [5, 2] } : n)),
  }
  const { overall } = run(problem)
  expect(overall.cells.n3).toEqual([5, 2])
  expect(overlaps(problem, overall)).toBe(false)
})

test('wide nodes do not overlap anything', () => {
  const problem: Problem = {
    ...chain(8),
    nodes: chain(8).nodes.map((n, i) => (i % 3 === 0 ? { ...n, width: 2 } : n)),
  }
  const { overall } = run(problem, { generations: 120, stall: 120 })
  expect(overlaps(problem, overall)).toBe(false)
})

test('it stops when nothing gets better', () => {
  const evolution = evolve(chain(3), { ga: { generations: 1000, stall: 5, population: 20 } })
  let g
  while (!evolution.done) g = evolution.step()
  expect(g!.generation).toBeLessThan(1000)
  expect(g!.progress).toBe(1)
})

test('an empty or single-node graph is fine', () => {
  expect(run({ nodes: [], edges: [] }, { generations: 3 }).overall.cells).toEqual({})
  expect(
    Object.keys(run({ nodes: [{ id: 'a' }], edges: [] }, { generations: 3 }).overall.cells),
  ).toEqual(['a'])
})

test('seeds that overlap, or leave nodes out, are repaired', () => {
  const problem: Problem = { ...chain(3), seeds: [{ n0: [0, 0], n1: [0, 0] }] }
  const evolution = evolve(problem, { ga: { generations: 2, stall: 2, population: 10 } })
  expect(overlaps(problem, evolution.overall())).toBe(false)
  expect(Object.keys(evolution.overall().cells)).toHaveLength(3)
})
