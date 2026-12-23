// Where the boxes go: in the order of the honeycomb layout, away from its centres, each on
// the nearest place of the row grid that keeps the gap. y counts down, in rows.
import type { Graph } from '@wada-wada/graph'
import { TECH } from '../config.ts'
import { distance, toWorld, type Hex } from '../hex.ts'
import { layoutGraph } from '../layout.ts'
import { sizeOf } from './size.ts'
import { finish, type Steps } from './steps.ts'

/** The top left corner of a box and its size, in whole rows. */
export interface Placed {
  x: number
  y: number
  width: number
  height: number
}

let last: { key: string; boxes: Map<string, Placed> } | undefined

export const clearPlaced = () => (last = undefined)

/** Whether two boxes are less than the gap apart on both axes. */
const crowded = (a: Placed, b: Placed) =>
  a.x < b.x + b.width + TECH.gap &&
  b.x < a.x + a.width + TECH.gap &&
  a.y < b.y + b.height + TECH.gap &&
  b.y < a.y + a.height + TECH.gap

/** The nearest top left to `wanted` where the box is not crowded by one of `placed`. */
function nearestFit(wanted: { x: number; y: number }, size: Placed, placed: readonly Placed[]) {
  const at = (x: number, y: number): Placed => ({ ...size, x, y })
  for (let k = 0; ; k++) {
    let best: Placed | undefined
    let bestFar = Infinity
    for (let dx = -k; dx <= k; dx++)
      for (let dy = -k; dy <= k; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== k) continue
        const box = at(wanted.x + dx, wanted.y + dy)
        const far = dx * dx + dy * dy
        if (far < bestFar && !placed.some((p) => crowded(box, p))) {
          best = box
          bestFar = far
        }
      }
    if (best) return best
  }
}

/**
 * Moves each box a row at a time towards a point while it keeps the gap, nearest first, so
 * that what is next to another is the gap from it and no more.
 */
function* compact(items: readonly { box: Placed; to: () => { x: number; y: number } }[]): Steps {
  const all = items.map((i) => i.box)
  const free = (box: Placed) => !all.some((other) => other !== box && crowded(box, other))
  for (let pass = 0; pass < TECH.passes; pass++) {
    let moved = false
    for (const { box, to } of items) {
      yield
      const goal = to()
      for (let step = true; step;) {
        step = false
        for (const axis of ['x', 'y'] as const) {
          const size = axis === 'x' ? box.width : box.height
          const off = goal[axis] - (box[axis] + size / 2)
          // less than a row off, as the middle of an odd box is: no step gets nearer
          if (Math.abs(off) < 1) continue
          const by = Math.sign(off)
          box[axis] += by
          if (free(box)) step = moved = true
          else box[axis] -= by
        }
      }
    }
    if (!moved) break
  }
}

/** The key that decides the layout: structure, never values. */
const keyOf = (graph: Graph, folded: ReadonlySet<string>) =>
  JSON.stringify([
    graph.nodes.map((n) => [n.id, n.type, Object.keys(n.params), folded.has(n.id)]),
    graph.edges.map((e) => [e.from, e.to, e.param, e.kind]),
  ])

/** The same, at once. */
export const placeBoxes = (graph: Graph, folded: ReadonlySet<string> = new Set()) =>
  finish(placeSteps(graph, folded))

/** Where the boxes go, in steps. */
export function* placeSteps(
  graph: Graph,
  folded: ReadonlySet<string> = new Set(),
): Steps<Map<string, Placed>> {
  const key = keyOf(graph, folded)
  if (last?.key === key) return last.boxes
  yield
  const cells = layoutGraph(graph)
  yield
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const destinations = graph.nodes.filter((n) => n.type === 'AudioDestinationNode')
  const centres: Hex[] = destinations.length
    ? destinations.map((n) => cells.get(n.id)!)
    : [{ q: 0, r: 0 }]
  const near = (cell: Hex) => centres.toSorted((a, b) => distance(cell, a) - distance(cell, b))[0]!
  const order = (id: string) => {
    const cell = cells.get(id)!
    const centre = near(cell)
    const from = toWorld(centre)
    const to = toWorld(cell)
    return { id, far: distance(cell, centre), angle: Math.atan2(to.y - from.y, to.x - from.x) }
  }
  const boxes = new Map<string, Placed>()
  // every floor at once, as the honeycomb does: a spot taken is taken on every floor, so that
  // hiding or showing a floor moves nothing and nothing overlaps seen from above
  const ids = graph.nodes
    .filter((n) => cells.has(n.id))
    .map((n) => order(n.id))
    .toSorted((a, b) => a.far - b.far || a.angle - b.angle || a.id.localeCompare(b.id))
  const placed: Placed[] = []
  for (const { id } of ids) {
    yield
    const { width, height } = sizeOf(byId.get(id)!, folded.has(id))
    const world = toWorld(cells.get(id)!)
    const wanted = {
      x: Math.round(world.x * TECH.scale - width / 2),
      y: Math.round(-world.y * TECH.scale * TECH.squash - height / 2),
    }
    const box = nearestFit(wanted, { x: 0, y: 0, width, height }, placed)
    placed.push(box)
    boxes.set(id, box)
  }
  // the point that each is drawn to: the middle of the destination that its cell is nearest
  const middle = (id: string) => {
    const cell = cells.get(id)!
    const dest = destinations
      .filter((d) => boxes.has(d.id))
      .toSorted((a, b) => distance(cell, cells.get(a.id)!) - distance(cell, cells.get(b.id)!))[0]
    const at = dest && boxes.get(dest.id)
    return at ? { x: at.x + at.width / 2, y: at.y + at.height / 2 } : { x: 0, y: 0 }
  }
  yield* compact(ids.map(({ id }) => ({ box: boxes.get(id)!, to: () => middle(id) })))
  last = { key, boxes }
  return boxes
}
