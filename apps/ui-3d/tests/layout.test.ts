import { emptyGraph, type Graph } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { cellsOf, nearestFree } from '../src/footprint.ts'
import { distance, fromWorld, ring, toWorld, type Hex } from '../src/hex.ts'
import { layoutGraph, pinned } from '../src/layout.ts'
import { graph, node } from './graph.ts'

const at = (g: Graph, id: string) => layoutGraph(g).get(id)!
const origin = { q: 0, r: 0 }

test('honeycomb with corners up and down', () => {
  expect(toWorld({ q: 1, r: 0 })).toEqual({ x: Math.sqrt(3), y: 0 })
  expect(ring(origin, 2)).toHaveLength(12)
})

test('rings count links to the destination, side taps included', () => {
  const g = graph(
    ['out', 'a', 'b', 'c', 'tap'],
    [
      ['a', 'out'],
      ['b', 'a'],
      ['c', 'out'],
      ['a', 'tap'],
    ],
  )
  expect(at(g, 'out')).toEqual(origin)
  expect(['a', 'c', 'b', 'tap'].map((id) => distance(at(g, id), origin))).toEqual([1, 1, 2, 2])
})

test('a single source sits left of the destination', () => {
  expect(toWorld(at(graph(['out', 'a'], [['a', 'out']]), 'a')).x).toBeLessThan(0)
})

test('a full ring spills outward, one node per cell', () => {
  const ids = Array.from({ length: 8 }, (_, i) => `n${i}`)
  const cells = layoutGraph(
    graph(
      ['out', ...ids],
      ids.map((id) => [id, 'out']),
    ),
  )
  expect(ids.map((id) => distance(cells.get(id)!, origin)).toSorted((a, b) => a - b)).toEqual([
    1, 1, 1, 1, 1, 1, 2, 2,
  ])
  expect(new Set([...cells.values()].map((h) => `${h.q},${h.r}`)).size).toBe(9)
})

const spread = (cells: Map<string, Hex>) => {
  const points = [...cells.values()].map(toWorld)
  const size = (k: 'x' | 'y') =>
    Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]))
  return { width: size('x'), height: size('y') }
}

test('groups keep one empty cell between them', () => {
  const g = graph(
    ['out1', 'out2', 'a', 'b', 'kb', 'inst'],
    [
      ['a', 'out1'],
      ['b', 'out2'],
      ['kb', 'inst'],
    ],
  )
  const cells = layoutGraph(g)
  const groups = [
    ['out1', 'a'],
    ['out2', 'b'],
    ['kb', 'inst'],
  ]
  for (const [i, one] of groups.entries())
    for (const other of groups.slice(i + 1))
      for (const a of one)
        for (const b of other)
          expect(distance(cells.get(a)!, cells.get(b)!)).toBeGreaterThanOrEqual(2)
})

test('small groups sit next to a large one, not in one long row', () => {
  const big = Array.from({ length: 12 }, (_, i) => `n${i}`)
  const small = ['a0', 'a1', 'b0', 'b1', 'c0', 'c1']
  const g = graph(
    ['out', ...big, ...small],
    [...big.map((id): [string, string] => [id, 'out']), ['a0', 'a1'], ['b0', 'b1'], ['c0', 'c1']],
  )
  const cells = layoutGraph(g)
  for (const id of small)
    expect(
      Math.min(...['out', ...big].map((n) => distance(cells.get(id)!, cells.get(n)!))),
    ).toBeLessThanOrEqual(3)
  const { width, height } = spread(cells)
  expect(width).toBeLessThan(14)
  expect(width / height).toBeLessThan(2.5)
  expect(layoutGraph(g)).toEqual(cells)
})

test('loops, self-links and missing ends still place every node once', () => {
  const g = graph(
    ['out', 'a', 'b', 'lone'],
    [
      ['a', 'b'],
      ['b', 'a'],
      ['a', 'a'],
      ['a', 'out'],
      ['b', 'gone'],
    ],
  )
  expect([...layoutGraph(g).keys()].toSorted((a, b) => a.localeCompare(b))).toEqual([
    'a',
    'b',
    'lone',
    'out',
  ])
})

test('empty graph, and the same graph twice', () => {
  expect(layoutGraph(emptyGraph()).size).toBe(0)
  const g = graph(['out', 'a'], [['a', 'out']])
  expect(layoutGraph(g)).toEqual(layoutGraph(structuredClone(g)))
})

test('world points give back their cell, and all neighbours are as far', () => {
  for (const cell of [0, 1, 2, 3].flatMap((k) => ring(origin, k))) {
    const { x, y } = toWorld(cell)
    expect(fromWorld(x, y)).toEqual(cell)
  }
  for (const near of ring(origin, 1)) {
    const { x, y } = toWorld(near)
    expect(Math.hypot(x, y)).toBeCloseTo(Math.sqrt(3))
  }
})

test('two nodes put into one cell are both there', () => {
  const cells = layoutGraph(graph(['out', 'a'], [['a', 'out']]))
  const result = pinned(
    cells,
    new Map([
      ['out', origin],
      ['a', origin],
      ['gone', origin],
    ]),
  )
  expect(result.size).toBe(2)
  expect(result.get('out')).toEqual(origin)
  expect(distance(result.get('a')!, origin)).toBe(1)
})

/** Keyboards linked to instruments, and many nodes around one output. */
function withKeyboards(): Graph {
  const around = Array.from({ length: 10 }, (_, i) => `n${i}`)
  const g = graph(
    ['out', ...around, 'inst', 'inst2'],
    [
      ...around.map((id): [string, string] => [id, 'out']),
      ['keys', 'n0'],
      ['more', 'n0'],
      ['k1', 'inst'],
      ['k2', 'inst2'],
    ],
  )
  const keyboards = ['keys', 'more', 'k1', 'k2'].map((id) => node(id, 'Keyboard', 0, 1))
  return { nodes: [...g.nodes, ...keyboards], edges: g.edges }
}

const widthsOf = (g: Graph) => new Map(g.nodes.map((n) => [n.id, n.type === 'Keyboard' ? 2 : 1]))
const covered = (g: Graph, cells: Map<string, Hex>, id: string) =>
  cellsOf(cells.get(id)!, widthsOf(g).get(id)!)
const keys = (g: Graph, cells: Map<string, Hex>) =>
  g.nodes.flatMap((n) => covered(g, cells, n.id).map((h) => `${h.q},${h.r}`))

test('wide nodes share no cell, and groups stay apart over all of them', () => {
  const g = withKeyboards()
  const cells = layoutGraph(g)
  const all = keys(g, cells)
  expect(all).toHaveLength(g.nodes.length + 4)
  expect(new Set(all).size).toBe(all.length)
  const main = ['out', 'n0', 'n1', 'n9', 'keys', 'more']
  const apart = [main, ['k1', 'inst'], ['k2', 'inst2']]
  for (const [i, one] of apart.entries())
    for (const other of apart.slice(i + 1))
      for (const a of one.flatMap((id) => covered(g, cells, id)))
        for (const b of other.flatMap((id) => covered(g, cells, id)))
          expect(distance(a, b)).toBeGreaterThanOrEqual(2)
})

test('a node pinned into the second cell of a keyboard keeps out of it', () => {
  const g = graph(['out', 'a'], [['a', 'out']])
  const wide: Graph = { nodes: [...g.nodes, node('k', 'Keyboard', 0, 1)], edges: g.edges }
  const widths = widthsOf(wide)
  const laid = layoutGraph(wide)
  // the keyboard is saved here, and a neighbour where its second half is now
  const result = pinned(
    laid,
    new Map([
      ['k', { q: 5, r: 0 }],
      ['a', { q: 6, r: 0 }],
    ]),
    widths,
  )
  expect(result.get('k')).toEqual({ q: 5, r: 0 })
  expect(result.get('a')).not.toEqual({ q: 6, r: 0 })
  expect(new Set(keys(wide, result)).size).toBe(4)
})

test('the nearest free place for a wide node has all of its cells free', () => {
  const taken = new Set(['1,0'])
  const at = nearestFree({ x: 0.1, y: 0 }, taken, 2)
  expect(cellsOf(at, 2).map((h) => `${h.q},${h.r}`)).not.toContain('1,0')
  expect(nearestFree({ x: Math.sqrt(3) / 2, y: 0 }, new Set(), 2)).toEqual({ q: 0, r: 0 })
})

test('a chain of constants and gains, as Tone.js makes them, runs left to right', () => {
  const g = graph(
    ['out', 'osc', 'c1', 'g1', 'c2', 'g2'],
    [
      ['c1', 'g1'],
      ['g1', 'c2'],
      ['c2', 'g2'],
      ['g2', 'osc'],
      ['osc', 'out'],
    ],
  )
  g.nodes[2]!.type = 'ConstantSourceNode'
  g.nodes[4]!.type = 'ConstantSourceNode'
  const cells = layoutGraph(g)
  const xs = ['c1', 'g1', 'c2', 'g2', 'osc'].map((id) => toWorld(cells.get(id)!).x)
  expect(xs).toEqual(xs.toSorted((a, b) => a - b))
})

test('a constant into a gain that has other inputs is not a chain', () => {
  const g = graph(
    ['out', 'master', 'osc', 'c'],
    [
      ['master', 'out'],
      ['osc', 'master'],
      ['c', 'master'],
    ],
  )
  g.nodes[3]!.type = 'ConstantSourceNode'
  const plain = layoutGraph({
    ...g,
    nodes: g.nodes.map((n) => ({ ...n, type: n.id === 'c' ? 'OscillatorNode' : n.type })),
  })
  expect(layoutGraph(g)).toEqual(plain)
})
