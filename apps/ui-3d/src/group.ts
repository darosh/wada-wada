// Groups of nodes that were made in one function or library object, and the dashed
// outline around their cells.
import type { Graph } from '@wada-wada/graph'
import { BALL, GRID, GROUP } from './config.ts'
import { corner, toWorld, type Hex } from './hex.ts'

/**
 * The nodes that go together, as ids: those made by one function, or by one library
 * object, and a node together with those that it is made of. A function called from several places in setup, as an LFO in each effect, is a
 * group for each call. Two or more, and a node is in one only. What the info panel calls `inside`.
 */
export const groupsOf = (graph: Graph): string[][] => namedGroupsOf(graph).map((g) => g.ids)

/** The groups with their names: that of the library object, or of the function. */
export function namedGroupsOf(graph: Graph): { name: string; ids: string[] }[] {
  const found = new Map<string, { name: string; ids: string[] }>()
  // a node made of others is a group with them, and so is not part of one of a function
  const composed = new Set<string>()
  for (const { id, members, within } of graph.nodes) {
    if (!members || within) continue
    found.set(`composite ${id}`, { name: id, ids: [id, ...members] })
    for (const member of [id, ...members]) composed.add(member)
  }
  for (const { id, type, source, group, via } of graph.nodes) {
    if (type === 'AudioDestinationNode' || composed.has(id)) continue
    const call = via?.map((site) => site.start).join('.') ?? ''
    const [key, name] = group?.[0]
      ? [`object ${group[0].name}`, group[0].name]
      : source?.fn
        ? [`function ${source.fn} ${call}`, source.fn]
        : ['', '']
    if (!key) continue
    const one = found.get(key) ?? { name, ids: [] }
    one.ids.push(id)
    found.set(key, one)
  }
  return [...found.values()].filter((g) => g.ids.length > 1)
}

type Point = [number, number]

const key = ([x, y]: Point) => `${Math.round(x * 1e3)},${Math.round(y * 1e3)}`

/**
 * The outlines of the cells as a whole, one loop for each island and each hole, with the
 * cells on the left of the way round.
 */
function loops(cells: Hex[]): Point[][] {
  const sides = new Map<string, [Point, Point]>()
  for (const cell of cells) {
    const { x, y } = toWorld(cell)
    const corners = Array.from({ length: 6 }, (_, i): Point => {
      const [dx, dy] = corner(i, GRID.cell)
      return [x + dx, y + dy]
    })
    for (let i = 0; i < 6; i++) {
      const [a, b] = [corners[i]!, corners[(i + 1) % 6]!]
      sides.set(`${key(a)}>${key(b)}`, [a, b])
    }
  }
  // a side that two cells share is walked both ways: it is not on the outline
  const next = new Map<string, [Point, Point]>()
  for (const [a, b] of sides.values())
    if (!sides.has(`${key(b)}>${key(a)}`)) next.set(key(a), [a, b])
  const seen = new Set<string>()
  const result: Point[][] = []
  for (const start of next.keys()) {
    const loop: Point[] = []
    for (let at = start, edge = next.get(at); edge && !seen.has(at); edge = next.get(at)) {
      seen.add(at)
      loop.push(edge[0])
      at = key(edge[1])
    }
    if (loop.length) result.push(loop)
  }
  return result
}

const ARC = 6

/**
 * A loop moved `inset` to the left, with round corners. The path, and where on it the
 * corners of the cells are: in the middle of their arcs.
 */
function rounded(loop: Point[], inset: number, radius: number) {
  const n = loop.length
  const unit = (from: Point, to: Point): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  }
  const path: Point[] = []
  const corners: number[] = []
  for (let i = 0; i < n; i++) {
    const at = loop[i]!
    const a = unit(loop[(i + n - 1) % n]!, at)
    const b = unit(at, loop[(i + 1) % n]!)
    const na: Point = [-a[1], a[0]]
    const nb: Point = [-b[1], b[0]]
    const scale = inset / (1 + na[0] * nb[0] + na[1] * nb[1])
    const v: Point = [at[0] + (na[0] + nb[0]) * scale, at[1] + (na[1] + nb[1]) * scale]
    const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])
    if (Math.abs(turn) < 1e-6) {
      corners.push(path.length)
      path.push(v)
      continue
    }
    const t = radius * Math.tan(Math.abs(turn) / 2)
    const from: Point = [v[0] - a[0] * t, v[1] - a[1] * t]
    const side = Math.sign(turn)
    const middle: Point = [from[0] + na[0] * side * radius, from[1] + na[1] * side * radius]
    const start = Math.atan2(from[1] - middle[1], from[0] - middle[0])
    corners.push(path.length + ARC / 2)
    for (let j = 0; j <= ARC; j++) {
      const angle = start + (turn * j) / ARC
      path.push([middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle)])
    }
  }
  return { path, corners }
}

/**
 * The dashed outline around cells, as pairs of points for lines. It runs half way
 * between the sides of the cells and the ring of a node. Cells that are apart each get
 * their own, a single cell a hexagon. There are `GROUP.gaps` gaps to a side of a cell,
 * with a dash on its corners.
 */
export function outline(cells: Hex[], z: number): Float32Array {
  const inset = GROUP.margin * ((Math.sqrt(3) / 2) * GRID.cell - BALL.radius)
  const pairs: number[] = []
  for (const loop of loops(cells)) {
    const { path, corners } = rounded(loop, inset, GROUP.round * GRID.cell)
    const lengths = [0]
    for (let i = 1; i <= path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i % path.length]!]
      lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]))
    }
    const total = lengths[path.length]!
    const pointAt = (distance: number): Point => {
      const s = ((distance % total) + total) % total
      let [low, high] = [0, path.length - 1]
      while (low < high) {
        const middle = (low + high + 1) >> 1
        if (lengths[middle]! <= s) low = middle
        else high = middle - 1
      }
      const [a, b] = [path[low]!, path[(low + 1) % path.length]!]
      const along = (s - lengths[low]!) / (lengths[low + 1]! - lengths[low]! || 1)
      return [a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along]
    }
    for (let i = 0; i < corners.length; i++) {
      const from = lengths[corners[i]!]!
      const to = i + 1 < corners.length ? lengths[corners[i + 1]!]! : lengths[corners[0]!]! + total
      const period = (to - from) / GROUP.gaps
      for (let k = 0; k < GROUP.gaps; k++) {
        const start = from + k * period - (GROUP.fill * period) / 2
        const step = (GROUP.fill * period) / GROUP.points
        for (let j = 0; j < GROUP.points; j++)
          for (const end of [j, j + 1]) pairs.push(...pointAt(start + end * step), z)
      }
    }
  }
  return new Float32Array(pairs)
}
