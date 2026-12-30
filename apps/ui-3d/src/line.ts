// The lines of the view: the curve of a link from port to port, its dashes and its
// ribbon, and the dashed outline of a node.
import type { EdgeKind } from '@wada-wada/graph'
import { GRID, LINK, RING } from './config.ts'

export type Vec3 = [number, number, number]

/** A cubic Bézier that leaves both ends in the direction given for it. */
export function curveBetween(a: Vec3, outA: Vec3, b: Vec3, outB: Vec3, samples: number): Vec3[] {
  const reach = Math.min(0.4 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 1.5 * GRID.cell)
  const c: Vec3 = [a[0] + outA[0] * reach, a[1] + outA[1] * reach, a[2] + outA[2] * reach]
  const d: Vec3 = [b[0] + outB[0] * reach, b[1] + outB[1] * reach, b[2] + outB[2] * reach]
  return Array.from({ length: samples }, (_, i) => {
    const t = i / (samples - 1)
    const u = 1 - t
    const at = (k: 0 | 1 | 2) =>
      u * u * u * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t * t * t * b[k]
    return [at(0), at(1), at(2)]
  })
}

/**
 * A path with its height set along it, from `from` at its start to `to` at its end, as a half
 * wave of a cosine over the way along the plan: level at both ports, and its bend spread over
 * the whole path, not kept to its ends.
 */
export function heightAlong(points: Vec3[], from: number, to: number): Vec3[] {
  let total = 0
  const along = points.map((p, i) => {
    if (i) total += Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1])
    return total
  })
  return points.map(([x, y], i): Vec3 => {
    const t = total ? along[i]! / total : 0
    return [x, y, from + ((to - from) * (1 - Math.cos(Math.PI * t))) / 2]
  })
}

/** The curve of two ports that point these ways in the plane, in radians. */
export const linkCurve = (a: Vec3, aAngle: number, b: Vec3, bAngle: number, samples: number) =>
  curveBetween(
    a,
    [Math.cos(aAngle), Math.sin(aAngle), 0],
    b,
    [Math.cos(bAngle), Math.sin(bAngle), 0],
    samples,
  )

const between = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/** Where along a path each of its points is, from the start. */
function lengthsOf(points: Vec3[]) {
  let sum = 0
  return points.map((point, i) => {
    const before = points[i - 1] ?? point
    sum += Math.hypot(point[0] - before[0], point[1] - before[1], point[2] - before[2])
    return sum
  })
}

/**
 * A path as dashes of about `on` with about `off` between them, with a dash at both
 * ends. Each has `count` points, so that a path of the same length gives as many.
 */
function spanOf(length: number, on: number, off: number) {
  const dashes = Math.max(1, Math.round((length + off) / (on + off)))
  // stretched to fit
  const scale = dashes > 1 ? length / (dashes * on + (dashes - 1) * off) : 1
  return { dashes, dash: dashes > 1 ? on * scale : length, period: (on + off) * scale }
}

export function dashed(points: Vec3[], on: number, off: number, count: number): Vec3[][] {
  const lengths = lengthsOf(points)
  const { dashes, dash, period } = spanOf(lengths.at(-1)!, on, off)
  /** The point this far along, from the piece it is in. */
  const at = (s: number) => {
    let i = 1
    while (i < points.length - 1 && lengths[i]! < s) i++
    const piece = lengths[i]! - lengths[i - 1]!
    return between(points[i - 1]!, points[i]!, piece ? (s - lengths[i - 1]!) / piece : 0)
  }
  return Array.from({ length: dashes }, (_, d) =>
    Array.from({ length: count }, (_, i) => at(d * period + (dash * i) / (count - 1))),
  )
}

/** What of a link is drawn: all of audio, dashes of modulation and dots of events. */
export function linkPieces(points: Vec3[], kind: EdgeKind): Vec3[][] {
  if (kind === 'audio' || kind === 'tip') return [points]
  return kind === 'modulation'
    ? dashed(points, LINK.dash, LINK.dashGap, LINK.dashPoints)
    : dashed(points, LINK.width, LINK.dotGap, 2)
}

/** How far along the whole link each of its pieces starts, so that they map as one line. */
export function pieceStarts(points: Vec3[], kind: EdgeKind): number[] {
  if (kind === 'audio' || kind === 'tip') return [0]
  const [on, off] = kind === 'modulation' ? [LINK.dash, LINK.dashGap] : [LINK.width, LINK.dotGap]
  const { dashes, dash, period } = spanOf(lengthsOf(points).at(-1)!, on, off)
  // with the gaps left out of the map, the end of a dash is where the next one starts
  return Array.from({ length: dashes }, (_, d) => d * (LINK.flow.gapsMapped ? period : dash))
}

/**
 * A flat band of some width along each path, turned to a camera that looks along
 * `-back`. Where a path runs right at the camera there is no way across, and that of
 * the point before is kept.
 */
export function ribbonOf(paths: Vec3[][], width: number, back: Vec3, starts: number[] = []) {
  const total = paths.reduce((sum, path) => sum + path.length, 0)
  const positions = new Float32Array(total * 6)
  const normals = new Float32Array(total * 6)
  // along the whole link in world units (`starts` is where each piece is on it), and across it from 0 to 1: the flow of a link reads them
  const uvs = new Float32Array(total * 4)
  const indices = new Uint32Array((total - paths.length) * 6)
  let vertex = 0
  let index = 0
  for (const [p, path] of paths.entries()) {
    /** Across the path at a point, or nothing where it runs at the camera. */
    const acrossAt = (i: number): Vec3 | undefined => {
      const before = path[i - 1] ?? path[i]!
      const after = path[i + 1] ?? path[i]!
      const t: Vec3 = [after[0] - before[0], after[1] - before[1], after[2] - before[2]]
      const across: Vec3 = [
        back[1] * t[2] - back[2] * t[1],
        back[2] * t[0] - back[0] * t[2],
        back[0] * t[1] - back[1] * t[0],
      ]
      const long = Math.hypot(...across)
      if (long > 1e-6 * Math.hypot(...t))
        return [across[0] / long, across[1] / long, across[2] / long]
    }
    // a start at the camera takes its way across from where the path first leaves it
    let side: Vec3 = [0, 0, 0]
    for (let i = 0; i < path.length; i++) {
      const found = acrossAt(i)
      if (!found) continue
      side = found
      break
    }
    let along = starts[p] ?? 0
    for (const [i, point] of path.entries()) {
      side = acrossAt(i) ?? side
      if (i) along += Math.hypot(...point.map((d, k) => d - path[i - 1]![k]!))
      uvs.set([along, 1, along, 0], vertex * 2)
      for (const way of [0.5, -0.5]) {
        for (let k = 0; k < 3; k++) {
          positions[vertex * 3 + k] = point[k]! + way * width * side[k]!
          normals[vertex * 3 + k] = back[k]!
        }
        vertex++
      }
      if (i) {
        const a = vertex - 4
        indices.set([a + 1, a + 3, a, a, a + 3, a + 2], index)
        index += 6
      }
    }
  }
  return { positions, normals, uvs, indices }
}

/** The point this far along a circle, or a pill with `half` of straight to each side. */
function around(half: number, radius: number, s: number): [number, number] {
  const end = Math.PI * radius
  const straight = 2 * half
  let left = s % (2 * end + 2 * straight)
  // the right end, the top, the left end and the bottom
  for (const [x, from] of [
    [half, -Math.PI / 2],
    [-half, Math.PI / 2],
  ] as const) {
    if (left <= end) {
      const angle = from + left / radius
      return [x + radius * Math.cos(angle), radius * Math.sin(angle)]
    }
    left -= end
    const y = x > 0 ? radius : -radius
    if (left <= straight) return [x - Math.sign(x) * left, y]
    left -= straight
  }
  return [half, -radius]
}

/** The point this far along a rectangle of `width` by `height`, from its bottom right, anticlockwise. */
function aroundBox(width: number, height: number, s: number): [number, number] {
  const [w, h] = [width / 2, height / 2]
  const corners = [
    [w, -h],
    [w, h],
    [-w, h],
    [-w, -h],
    [w, -h],
  ] as const
  let left = s % (2 * (width + height))
  for (let i = 0; i < 4; i++) {
    const [a, b] = [corners[i]!, corners[i + 1]!]
    const run = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (left <= run)
      return [a[0] + ((b[0] - a[0]) * left) / run, a[1] + ((b[1] - a[1]) * left) / run]
    left -= run
  }
  return [w, -h]
}

/**
 * The dashed outline of a node, as pairs of points for lines. `phase` moves the dashes
 * along it, 1 being from one dash to the next. As many points for every phase.
 * A box, given as its width and height, is the outline of a rectangle instead of a pill.
 */
export function ringDashes(
  half: number,
  radius: number,
  phase: number,
  box?: { width: number; height: number },
): Float32Array {
  const length = box ? 2 * (box.width + box.height) : 2 * Math.PI * radius + 4 * half
  const count = Math.round(length / RING.period)
  const period = length / count
  const step = (RING.fill * period) / RING.points
  const positions = new Float32Array(count * RING.points * 2 * 3)
  let at = 0
  for (let dash = 0; dash < count; dash++)
    for (let i = 0; i < RING.points; i++)
      for (const end of [i, i + 1]) {
        const along = (dash + (((phase % 1) + 1) % 1)) * period + end * step
        const [x, y] = box ? aroundBox(box.width, box.height, along) : around(half, radius, along)
        positions.set([x, y, 0], at)
        at += 3
      }
  return positions
}

/** The sides of triangles as pairs of vertices, each once: the lines of a wireframe. */
export function edgesOf(triangles: ArrayLike<number>) {
  const seen = new Set<string>()
  const lines: number[] = []
  for (let i = 0; i < triangles.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k]!
      const b = triangles[i + ((k + 1) % 3)]!
      const key = a < b ? `${a} ${b}` : `${b} ${a}`
      if (seen.has(key)) continue
      seen.add(key)
      lines.push(a, b)
    }
  return new Uint32Array(lines)
}
