// What makes layouts from layouts: swaps of two cells, and a crossover that takes the nodes of
// a region from one parent and lets the others find the holes that are left.
import type { Config } from './config.ts'
import { keyOf, ring, worldX, worldY } from './hex.ts'
import {
  blank,
  clone,
  fits,
  nearestFree,
  occupancy,
  occupy,
  type Individual,
  type Prepared,
} from './problem.ts'
import type { Rng } from './rng.ts'

/** The box of the anchors, in axial coordinates. */
function box(ind: Pick<Individual, 'q' | 'r'>) {
  return {
    q: [Math.min(...ind.q), Math.max(...ind.q)] as const,
    r: [Math.min(...ind.r), Math.max(...ind.r)] as const,
  }
}

/**
 * Swaps what is in two cells: a node and what is in a cell near it or anywhere in the box
 * of the layout, which is another node or nothing. Gives whether anything changed. A node
 * of another width that does not fit in the cell it is sent to makes the swap not happen.
 */
export function swap(p: Prepared, ind: Individual, rng: Rng, config: Config): boolean {
  if (!p.movable.length) return false
  const i = rng.pick(p.movable)
  const [q, r] = [ind.q[i]!, ind.r[i]!]
  let target: { q: number; r: number }
  if (rng.next() < config.ga.nearSwap) {
    target = rng.pick(ring(q, r, 1 + rng.below(config.ga.near)))
  } else {
    const b = box(ind)
    target = {
      q: b.q[0] - 1 + rng.below(b.q[1] - b.q[0] + 3),
      r: b.r[0] - 1 + rng.below(b.r[1] - b.r[0] + 3),
    }
  }
  if (target.q === q && target.r === r) return false
  const taken = occupancy(p, ind)
  // the node in that cell: the one whose row of cells holds it
  const j = [...Array(p.width[i]!).keys()]
    .map((k) => taken.get(keyOf(target.q + k, target.r)))
    .find((o) => o !== undefined && o !== i)
  if (j === undefined) {
    const without = new Set([i])
    const free = occupancy(p, ind, without)
    if (!fits(p, free, i, target.q, target.r)) return false
    ind.q[i] = target.q
    ind.r[i] = target.r
    return true
  }
  if (p.fixed[j]) return false
  const without = new Set([i, j])
  const free = occupancy(p, ind, without)
  // j goes to where i was, i to where j is
  const [jq, jr] = [ind.q[j]!, ind.r[j]!]
  if (!fits(p, free, i, jq, jr)) return false
  occupy(p, free, i, jq, jr)
  if (!fits(p, free, j, q, r)) return false
  ind.q[i] = jq
  ind.r[i] = jr
  ind.q[j] = q
  ind.r[j] = r
  return true
}

/** A copy with one swap, and more of them by chance. At least one that happens, if one can. */
export function mutate(p: Prepared, parent: Individual, rng: Rng, config: Config): Individual {
  const child = clone(parent)
  let done = 0
  for (let tries = 0; tries < 20 && !done; tries++) done += swap(p, child, rng, config) ? 1 : 0
  while (done && rng.next() < config.ga.moreSwaps) swap(p, child, rng, config)
  return child
}

const mx = (ind: Individual, i: number) => worldX(ind.q[i]!, ind.r[i]!)
const my = (ind: Individual, i: number) => worldY(ind.r[i]!)

/**
 * A child with the nodes near a spot of `a` where `a` has them, and the others as near as
 * they can get to where `b` has them: a cell that `b` wants may be taken, and then the node
 * goes to the closest hole. `b` is first moved so that what the two share lines up.
 */
export function cross(p: Prepared, a: Individual, b: Individual, rng: Rng): Individual {
  const n = p.ids.length
  const child = blank(n)
  const taken = new Map<number, number>()
  const from = rng.pick(p.movable.length ? p.movable : [0])
  const order = [...Array(n).keys()].toSorted(
    (x, y) =>
      Math.hypot(mx(a, x) - mx(a, from), my(a, x) - my(a, from)) -
      Math.hypot(mx(a, y) - mx(a, from), my(a, y) - my(a, from)),
  )
  // a share between a third and two thirds
  const count = Math.round(n * (1 / 3 + rng.next() / 3))
  const mine = new Set(order.slice(0, count))
  for (let i = 0; i < n; i++) if (p.fixed[i]) mine.add(i)
  let [dq, dr] = [0, 0]
  const shared = [...mine].filter((i) => !p.fixed[i])
  if (shared.length) {
    for (const i of shared) {
      dq += a.q[i]! - b.q[i]!
      dr += a.r[i]! - b.r[i]!
    }
    dq = Math.round(dq / shared.length)
    dr = Math.round(dr / shared.length)
  }
  for (const i of mine) {
    child.q[i] = a.q[i]!
    child.r[i] = a.r[i]!
    occupy(p, taken, i, a.q[i]!, a.r[i]!)
  }
  // the nearest to the region first, so that the others grow out from it
  for (const i of order) {
    if (mine.has(i)) continue
    const [q, r] = [b.q[i]! + dq, b.r[i]! + dr]
    const cell = fits(p, taken, i, q, r) ? { q, r } : nearestFree(p, taken, i, q, r, rng)
    child.q[i] = cell.q
    child.r[i] = cell.r
    occupy(p, taken, i, cell.q, cell.r)
  }
  return child
}

/** A layout made from nothing: the nodes in a random order, each near a random cell of a small area. */
export function scatter(p: Prepared, rng: Rng): Individual {
  const n = p.ids.length
  const ind = blank(n)
  const taken = new Map<number, number>()
  const fixed = [...Array(n).keys()].filter((i) => p.fixed[i])
  for (const i of fixed) {
    ind.q[i] = p.at[i]![0]
    ind.r[i] = p.at[i]![1]
    occupy(p, taken, i, ind.q[i]!, ind.r[i]!)
  }
  const spread = Math.ceil(Math.sqrt(n)) + 1
  const [cq, cr] = fixed.length ? p.at[fixed[0]!]! : [0, 0]
  for (const i of rng.shuffle([...p.movable])) {
    const want = {
      q: cq + rng.below(spread) - (spread >> 1),
      r: cr + rng.below(spread) - (spread >> 1),
    }
    const cell = nearestFree(p, taken, i, want.q, want.r, rng)
    ind.q[i] = cell.q
    ind.r[i] = cell.r
    occupy(p, taken, i, cell.q, cell.r)
  }
  return ind
}

/** A seed turned into a layout: nodes it leaves out, or puts in the way, go to the nearest hole. */
export function fromSeed(
  p: Prepared,
  seed: Readonly<Record<string, readonly [number, number]>>,
  rng: Rng,
): Individual {
  const n = p.ids.length
  const ind = blank(n)
  const taken = new Map<number, number>()
  for (let i = 0; i < n; i++)
    if (p.fixed[i]) {
      ind.q[i] = p.at[i]![0]
      ind.r[i] = p.at[i]![1]
      occupy(p, taken, i, ind.q[i]!, ind.r[i]!)
    }
  for (const i of p.movable) {
    const at = seed[p.ids[i]!] ?? [0, 0]
    const cell = fits(p, taken, i, at[0], at[1])
      ? { q: at[0], r: at[1] }
      : nearestFree(p, taken, i, at[0], at[1], rng)
    ind.q[i] = cell.q
    ind.r[i] = cell.r
    occupy(p, taken, i, cell.q, cell.r)
  }
  return ind
}
