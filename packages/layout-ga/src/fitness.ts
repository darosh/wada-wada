// The cost of a layout. Links are not curves here: each is the straight line of cells
// between two nodes, and what it crosses is the sides of those cells. Two links that use the
// same side overlap, and counting is a lookup, with no geometry to intersect.
import type { Config } from './config.ts'
import { distance, keyOf, line, sideOf, worldX, worldY } from './hex.ts'
import { route } from './route.ts'
import { footprint, type Individual, type Prepared } from './problem.ts'

export interface Breakdown {
  compact: number
  gap: number
  length: number
  overlap: number
  blocked: number
  detour: number
  area: number
  shape: number
}

/** A node alone far from the others is a gap, which the shape of the box must not buy. */
function gapOf(p: Prepared, ind: Pick<Individual, 'q' | 'r'>, config: Config) {
  const free = config.weights.gapFree + 1
  let gap = 0
  for (let i = 0; i < p.ids.length; i++) {
    let near = Infinity
    for (let j = 0; j < p.ids.length; j++)
      if (j !== i) {
        const d = distance(ind.q[i]!, ind.r[i]!, ind.q[j]!, ind.r[j]!) - (p.width[j]! - 1)
        near = Math.min(near, d)
      }
    if (near > free) gap += (near - free) ** 2
  }
  return gap
}

/** What the links cost: their length, where they run along each other, and what is in their way. */
function linksOf(
  p: Prepared,
  ind: Pick<Individual, 'q' | 'r'>,
  taken: ReadonlyMap<number, number>,
  config: Config,
) {
  const routed = config.weights.detour > 0
  const box = routed ? boundsOf(p, ind) : undefined
  let [length, blocked, overlap, detour] = [0, 0, 0, 0]
  const sides = new Set<number>()
  for (const [a, b] of p.edges) {
    // between the two cells, one from each node, that are the closest
    let near = Infinity
    let [aq, bq] = [ind.q[a]!, ind.q[b]!]
    for (let k = 0; k < p.width[a]!; k++)
      for (let m = 0; m < p.width[b]!; m++) {
        const d = distance(ind.q[a]! + k, ind.r[a]!, ind.q[b]! + m, ind.r[b]!)
        if (d < near) [near, aq, bq] = [d, ind.q[a]! + k, ind.q[b]! + m]
      }
    const straight = line(aq, ind.r[a]!, bq, ind.r[b]!)
    const inWay = straight.slice(1, -1).filter((c) => {
      const owner = taken.get(keyOf(c.q, c.r))
      return owner !== undefined && owner !== a && owner !== b
    }).length
    blocked += inWay
    let cells = straight
    if (box && inWay) {
      const ends = new Set([
        ...footprint(ind.q[a]!, ind.r[a]!, p.width[a]!),
        ...footprint(ind.q[b]!, ind.r[b]!, p.width[b]!),
      ])
      const way = route(straight[0]!, straight.at(-1)!, taken, ends, box)
      // shut in: as long as it can be, and no side to share
      if (way) detour += way.length - straight.length
      else detour += SHUT
      cells = way ?? straight
    }
    const steps = cells.length - 1
    if (steps > 1) length += (steps - 1) ** config.weights.lengthPower
    let before = keyOf(cells[0]!.q, cells[0]!.r)
    for (let k = 1; k < cells.length; k++) {
      const key = keyOf(cells[k]!.q, cells[k]!.r)
      const side = sideOf(before, key)
      if (sides.has(side)) overlap++
      else sides.add(side)
      before = key
    }
  }
  return { length, overlap, blocked, detour }
}

/** What a link costs that has no way out, in steps of detour. */
const SHUT = 12

/** The box of the nodes in axial coordinates, two cells wider all round. */
function boundsOf(p: Prepared, ind: Pick<Individual, 'q' | 'r'>) {
  const ends = ind.q.map((q, i) => q + p.width[i]! - 1)
  return {
    q: [Math.min(...ind.q) - 2, Math.max(...ends) + 2] as const,
    r: [Math.min(...ind.r) - 2, Math.max(...ind.r) + 2] as const,
  }
}

/** The numbers that are counted in a layout, before they are weighed. */
export function measure(p: Prepared, ind: Pick<Individual, 'q' | 'r'>, config: Config) {
  const n = p.ids.length
  const taken = new Map<number, number>()
  const cx: number[] = []
  const cy: number[] = []
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < n; i++) {
    const [q, r, w] = [ind.q[i]!, ind.r[i]!, p.width[i]!]
    for (const key of footprint(q, r, w)) taken.set(key, i)
    cx.push(worldX(q + (w - 1) / 2, r))
    cy.push(worldY(r))
    left = Math.min(left, worldX(q, r))
    right = Math.max(right, worldX(q + w - 1, r))
    bottom = Math.min(bottom, worldY(r))
    top = Math.max(top, worldY(r))
  }

  let compact = 0
  for (const group of p.groups) {
    let [mx, my] = [0, 0]
    for (const i of group) [mx, my] = [mx + cx[i]!, my + cy[i]!]
    mx /= group.length
    my /= group.length
    // as far as one cell is wide, so that a weight of 1 is a step
    for (const i of group) compact += Math.hypot(cx[i]! - mx, cy[i]! - my) / Math.sqrt(3)
  }

  const gap = gapOf(p, ind, config)

  const links = linksOf(p, ind, taken, config)

  // the box: the width of a cell is its own, and a row is as high as two sides
  const w = right - left + Math.sqrt(3)
  const h = top - bottom + 2
  // in rows, which are 1.5 high
  const size = Math.max(w / config.ga.aspect, h) / 1.5
  const ratio = Math.log(w / h / config.ga.aspect)
  return { compact, gap, ...links, area: size * size, shape: ratio * ratio * n }
}

export function costOf(p: Prepared, ind: Pick<Individual, 'q' | 'r'>, config: Config) {
  const m = measure(p, ind, config)
  const w = config.weights
  return (
    m.compact * w.compact +
    m.gap * w.gap +
    m.length * w.length +
    m.overlap * w.overlap +
    m.blocked * w.blocked +
    m.detour * w.detour +
    m.area * w.area +
    m.shape * w.shape
  )
}

export function breakdown(
  p: Prepared,
  ind: Pick<Individual, 'q' | 'r'>,
  config: Config,
): Breakdown {
  const m = measure(p, ind, config)
  const w = config.weights
  return {
    compact: m.compact * w.compact,
    gap: m.gap * w.gap,
    length: m.length * w.length,
    overlap: m.overlap * w.overlap,
    blocked: m.blocked * w.blocked,
    detour: m.detour * w.detour,
    area: m.area * w.area,
    shape: m.shape * w.shape,
  }
}
