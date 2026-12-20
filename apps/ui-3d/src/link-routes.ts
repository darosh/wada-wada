// The paths of the links around the nodes that are in the way. Routing is the costly part of placing
// links, so a link keeps its path until its ends move, or a node that comes into the way or leaves
// it can change it; and the links that may be changed are routed a few in a frame.

import { pathBetween, REACH, type End } from './route.ts'
import type { Vec3 } from './line.ts'

/** The most that a frame spends on routing links whose way changed, in ms. */
export const ROUTE_BUDGET = 4

/** What a path was made for, as text: where its two ends are and where they face. */
export const endsKey = (a: End, b: End) => [...a.at, a.angle, ...b.at, b.angle].join(',')

function lengthOf(points: Vec3[]) {
  let sum = 0
  for (let i = 1; i < points.length; i++)
    sum += Math.hypot(
      points[i]![0] - points[i - 1]![0],
      points[i]![1] - points[i - 1]![1],
      points[i]![2] - points[i - 1]![2],
    )
  return sum
}

type Place = { x: number; y: number }

/** The part of a link that routing is about. */
export interface Routable {
  /** The path as it is with the camera head on. */
  flat: Vec3[]
  /** It goes around nodes in the way. */
  routed: boolean
  ends?: [End, End]
  /**
   * How the path was routed: for which ends, in which state of the nodes in the way
   * (`at`), how long it is and where it runs from and to.
   */
  route?: { ends: string; at: number; length: number; a: Vec3; b: Vec3 }
}

export class LinkRoutes {
  /** The cells that nodes stand in on the grid, and so are in the way of links: not those that are off it. */
  #way = new Map<string, Place>()
  #wayList: Place[] = []
  #dirty = true
  /** How often the cells in the way changed, and which cells did in each change, until all links took notice. */
  #version = 0
  #revised = -1
  #changes: { version: number; cells: Place[] }[] = []
  /** Links whose path may not be the shortest since the cells in the way changed: routed a few in a frame. */
  #stale = new Set<string>()
  /** How long a route took lately, in ms. */
  #ms = 2

  /** Whether links wait to be routed anew. */
  get pending() {
    return this.#stale.size > 0
  }

  /** The cells in the way may have changed. */
  invalidate() {
    this.#dirty = true
  }

  /** A new graph: what was in the way stays known, as the new cells are compared with it. */
  reset() {
    this.#dirty = true
    this.#revised = -1
    this.#stale.clear()
  }

  /** The link has a path that is right now. */
  forget(id: string) {
    this.#stale.delete(id)
  }

  /** Takes the cells in the way again, if they may have changed. `occupied` gives them by key. */
  refresh(occupied: () => Map<string, Place>) {
    if (!this.#dirty) return
    this.#dirty = false
    const next = occupied()
    const cells = [
      ...[...next].filter(([k]) => !this.#way.has(k)).map(([, p]) => p),
      ...[...this.#way].filter(([k]) => !next.has(k)).map(([, p]) => p),
    ]
    this.#way = next
    if (!cells.length) return
    this.#wayList = [...next.values()]
    this.#changes.push({ version: ++this.#version, cells })
  }

  /**
   * Whether the change of the cells in the way can have changed the shortest path of a
   * link. A shorter path than the one it has lies inside the ellipse of its two ends with
   * its length as the sum of the distances, and so does a cell that touches the old one.
   */
  #touches({ route }: Routable) {
    const { at, length, a, b } = route!
    const reach = length + 2 * REACH
    return this.#changes.some(
      ({ version, cells }) =>
        version > at &&
        cells.some(
          (c) => Math.hypot(c.x - a[0], c.y - a[1]) + Math.hypot(c.x - b[0], c.y - b[1]) <= reach,
        ),
    )
  }

  /** The path of a link round the nodes that are in the way. */
  route(link: Routable) {
    const [a, b] = link.ends!
    const path = pathBetween(a, b, this.#wayList)
    link.flat = path.points
    link.routed = path.routed
    link.route = {
      ends: endsKey(a, b),
      at: this.#version,
      length: lengthOf(path.points),
      a: a.at,
      b: b.at,
    }
  }

  /** Sorts out which links the cells that came into the way or left it can change. */
  revise(links: ReadonlyMap<string, Routable>) {
    if (this.#revised === this.#version) return
    this.#revised = this.#version
    for (const [id, link] of links) {
      if (!link.route || link.route.at === this.#version) continue
      if (this.#touches(link)) this.#stale.add(id)
      else link.route.at = this.#version
    }
  }

  /**
   * Routes the links that are stale, as many as the time allows and one at least. A route
   * takes about as long as the last ones did, so one that would run over is left for the next frame.
   */
  settle(until: number, reshape: Set<string>, links: ReadonlyMap<string, Routable>) {
    let first = true
    for (const id of this.#stale) {
      const now = performance.now()
      if (!first && now + this.#ms > until) break
      first = false
      this.#stale.delete(id)
      const link = links.get(id)
      if (!link?.route || link.route.at === this.#version) continue
      this.route(link)
      this.#ms = 0.7 * this.#ms + 0.3 * (performance.now() - now)
      reshape.add(id)
    }
  }

  /** Nothing waits: the changes that were seen to are forgotten. */
  rest() {
    if (!this.#stale.size) this.#changes.length = 0
  }
}
