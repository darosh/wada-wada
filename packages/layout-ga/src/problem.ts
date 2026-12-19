// What is laid out, and how a layout of it is held.
import { keyOf, ring, type Cell } from './hex.ts'
import type { Rng } from './rng.ts'

export type Anchor = readonly [q: number, r: number]

export interface ProblemNode {
  id: string
  /** Cells in a row that the node takes, from its anchor to the right. */
  width?: number
  /** Stays in `at`, where every layout has it. */
  fixed?: boolean
  at?: Anchor
}

export interface Problem {
  nodes: readonly ProblemNode[]
  /** Links, whichever way they go. Those to unknown nodes, and to the node itself, are ignored. */
  edges: readonly { from: string; to: string }[]
  /** Nodes that belong together, apart from those that are linked. */
  groups?: readonly (readonly string[])[]
  /** Layouts to start from: the first population is made from them. */
  seeds?: readonly Readonly<Record<string, Anchor>>[]
}

/** The problem as numbers: nodes are their positions in `ids`. */
export interface Prepared {
  ids: string[]
  width: number[]
  fixed: boolean[]
  /** Where the fixed nodes are. */
  at: Anchor[]
  /** Each link once. */
  edges: [number, number][]
  /** Sets of nodes that should be near each other: those that are linked, and those given. */
  groups: number[][]
  movable: number[]
  seeds: Readonly<Record<string, Anchor>>[]
}

/** A layout: anchors of the nodes, in the order of `ids`. */
export interface Individual {
  q: number[]
  r: number[]
  cost: number
}

export function prepare(problem: Problem): Prepared {
  const ids = problem.nodes.map((n) => n.id)
  const index = new Map(ids.map((id, i) => [id, i]))
  const width = problem.nodes.map((n) => Math.max(1, n.width ?? 1))
  const fixed = problem.nodes.map((n) => !!n.fixed && !!n.at)
  const at = problem.nodes.map((n): Anchor => n.at ?? [0, 0])
  const seen = new Set<string>()
  const edges: [number, number][] = []
  const parent = ids.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)))
  for (const { from, to } of problem.edges) {
    const a = index.get(from)
    const b = index.get(to)
    if (a === undefined || b === undefined || a === b) continue
    const key = a < b ? `${a},${b}` : `${b},${a}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push([a, b])
    parent[find(a)] = find(b)
  }
  const components = new Map<number, number[]>()
  for (let i = 0; i < ids.length; i++)
    components.set(find(i), [...(components.get(find(i)) ?? []), i])
  const given = (problem.groups ?? []).map((g) =>
    g.map((id) => index.get(id)).filter((i): i is number => i !== undefined),
  )
  const groups = [...components.values(), ...given].filter((g) => g.length > 1)
  return {
    ids,
    width,
    fixed,
    at,
    edges,
    groups,
    movable: ids.map((_, i) => i).filter((i) => !fixed[i]),
    seeds: [...(problem.seeds ?? [])],
  }
}

/** The keys of the cells that a node takes from an anchor. */
export const footprint = (q: number, r: number, width: number) =>
  Array.from({ length: width }, (_, k) => keyOf(q + k, r))

/** Which node takes each cell. */
export function occupancy(
  p: Prepared,
  ind: Pick<Individual, 'q' | 'r'>,
  skip?: ReadonlySet<number>,
) {
  const taken = new Map<number, number>()
  for (let i = 0; i < p.ids.length; i++) {
    if (skip?.has(i)) continue
    for (const key of footprint(ind.q[i]!, ind.r[i]!, p.width[i]!)) taken.set(key, i)
  }
  return taken
}

/** Whether the node can be there, apart from the nodes in `except`, which are not in `taken`. */
export const fits = (
  p: Prepared,
  taken: ReadonlyMap<number, number>,
  i: number,
  q: number,
  r: number,
) => footprint(q, r, p.width[i]!).every((key) => !taken.has(key))

/** The free anchor nearest to a wanted one, ties by chance. */
export function nearestFree(
  p: Prepared,
  taken: ReadonlyMap<number, number>,
  i: number,
  wantQ: number,
  wantR: number,
  rng: Rng,
): Cell {
  for (let k = 0; ; k++) {
    const free = ring(wantQ, wantR, k).filter((c) => fits(p, taken, i, c.q, c.r))
    if (free.length) return rng.pick(free)
  }
}

/** Takes the node's cells into `taken`. */
export function occupy(p: Prepared, taken: Map<number, number>, i: number, q: number, r: number) {
  for (const key of footprint(q, r, p.width[i]!)) taken.set(key, i)
}

export const clone = (ind: Individual): Individual => ({
  q: [...ind.q],
  r: [...ind.r],
  cost: ind.cost,
})

/** A layout with every node at the origin, to be filled in. */
export const blank = (n: number): Individual => ({
  q: Array.from({ length: n }, () => 0),
  r: Array.from({ length: n }, () => 0),
  cost: Infinity,
})
