// The triangles of what nodes are made of. Everything flat is at z = 0 and faces +z.

export interface Mesh {
  positions: Float32Array
  indices: Uint32Array
}

export type Point = [x: number, y: number]

/** A convex outline, counterclockwise, as a strip from one end of it to the other. */
function strip(count: number, from = 0) {
  const indices: number[] = []
  for (let low = 0, high = count - 1, turn = false; high - low > 1; turn = !turn) {
    if (turn) indices.push(from + low, from + high - 1, from + high--)
    else indices.push(from + low, from + ++low, from + high)
  }
  return indices
}

const flat = (points: Point[], indices: number[]): Mesh => ({
  positions: new Float32Array(points.flatMap(([x, y]) => [x, y, 0])),
  indices: new Uint32Array(indices),
})

/** `count` points of a part of a circle, in radians, both ends with it. */
const arc = (x: number, y: number, radius: number, from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i): Point => {
    const angle = from + ((to - from) * i) / (count - 1)
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
  })

const circle = (x: number, y: number, radius: number, segments: number) =>
  arc(x, y, radius, 0, 2 * Math.PI * (1 - 1 / segments), segments)

export const discData = (x: number, y: number, radius: number, segments: number) =>
  flat(circle(x, y, radius, segments), strip(segments))

/** A convex outline, counterclockwise. */
export const polygonData = (points: Point[]) => flat(points, strip(points.length))

/**
 * A convex outline, counterclockwise, with some depth: a front, a back and sides. A
 * `hole` is the same outline this much smaller.
 */
export function extrudeData(outline: Point[], depth: number, hole = 0) {
  const n = outline.length
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const add = (points: number[][], normal: number[], triangles: number[]) => {
    const first = positions.length / 3
    positions.push(...points.flat())
    for (let i = 0; i < points.length; i++) normals.push(...normal)
    indices.push(...triangles.map((i) => first + i))
  }
  const inner = outline.map(([x, y]): Point => [x * hole, y * hole])
  // between the outline and its hole, or all of it
  const face = hole
    ? outline.flatMap((_, i) => {
        const j = (i + 1) % n
        return [i, j, n + i, j, n + j, n + i]
      })
    : strip(n)
  const points = hole ? [...outline, ...inner] : outline
  for (const side of [1, -1]) {
    // the back is seen from the other way around
    const turned = side > 0 ? face : face.toReversed()
    add(
      points.map(([x, y]) => [x, y, (side * depth) / 2]),
      [0, 0, side],
      turned,
    )
  }
  const sides = (around: Point[], out: number) => {
    for (const [i, [ax, ay]] of around.entries()) {
      const [bx, by] = around[(i + 1) % n]!
      const length = Math.hypot(bx - ax, by - ay) || 1
      add(
        [
          [ax, ay, -depth / 2],
          [bx, by, -depth / 2],
          [ax, ay, depth / 2],
          [bx, by, depth / 2],
        ],
        [(out * (by - ay)) / length, (out * (ax - bx)) / length, 0],
        out > 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3],
      )
    }
  }
  sides(outline, 1)
  if (hole) sides(inner, -1)
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  }
}

/** From its lower left corner. */
export const rectData = (x: number, y: number, width: number, height: number) =>
  flat(
    [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ],
    strip(4),
  )

/** A rectangle `length` by `width` about a middle, turned `angle` radians from pointing right. */
export function quadData(x: number, y: number, length: number, width: number, angle: number) {
  const [ax, ay] = [(Math.cos(angle) * length) / 2, (Math.sin(angle) * length) / 2]
  const [bx, by] = [(-Math.sin(angle) * width) / 2, (Math.cos(angle) * width) / 2]
  return flat(
    [
      [x - ax - bx, y - ay - by],
      [x + ax - bx, y + ay - by],
      [x + ax + bx, y + ay + by],
      [x - ax + bx, y - ay + by],
    ],
    strip(4),
  )
}

/**
 * The direction of each piece of a line; one with no length, as the spare points of a wave
 * repeat the last, goes the way of the piece before it, or of the next one at the start.
 */
function directions(points: Point[]) {
  const pieces = Math.max(0, points.length - 1)
  const dx = new Float64Array(pieces)
  const dy = new Float64Array(pieces)
  let firstX = 1
  let firstY = 0
  let found = false
  for (let i = 0; i < pieces; i++) {
    const [ax, ay] = points[i]!
    const [bx, by] = points[i + 1]!
    const length = Math.hypot(bx - ax, by - ay)
    if (length > 1e-9) {
      dx[i] = (bx - ax) / length
      dy[i] = (by - ay) / length
      if (!found) {
        found = true
        firstX = dx[i]!
        firstY = dy[i]!
      }
    } else dx[i] = dy[i] = Number.NaN
  }
  for (let i = 0; i < pieces; i++)
    if (Number.isNaN(dx[i])) {
      dx[i] = i > 0 ? dx[i - 1]! : firstX
      dy[i] = i > 0 ? dy[i - 1]! : firstY
    }
  return { dx, dy, firstX, firstY }
}

/**
 * A line of some width through points, with the sides of its pieces joined at the
 * points: two vertices for each, so that a bend has no overlaps or notches.
 */
export function lineData(points: Point[], width: number): Mesh {
  const half = width / 2
  const count = points.length
  const last = count - 1
  const { dx, dy, firstX, firstY } = directions(points)
  const pieces = dx.length
  // a line that ends where it starts is joined there too, as a ring
  const closed =
    last > 1 &&
    Math.hypot(points[0]![0] - points[last]![0], points[0]![1] - points[last]![1]) < 1e-9
  const positions = new Float32Array(count * 6)
  for (let i = 0; i < count; i++) {
    const ends = i === 0 || i === last
    const b = closed && ends ? last - 1 : Math.max(0, i - 1)
    const a = closed && ends ? 0 : Math.min(last - 1, i)
    const bx = b >= 0 && b < pieces ? dx[b]! : firstX
    const by = b >= 0 && b < pieces ? dy[b]! : firstY
    const ax = a >= 0 && a < pieces ? dx[a]! : firstX
    const ay = a >= 0 && a < pieces ? dy[a]! : firstY
    // the normals of both pieces, and the one between them as long as it must be
    const nx = by + ay
    const ny = -(bx + ax)
    const along = Math.hypot(nx, ny)
    const mx = along ? nx / along : by
    const my = along ? ny / along : -bx
    const cut = Math.max(mx * by - my * bx, 0.25)
    const reach = half / cut
    const [x, y] = points[i]!
    positions.set([x + mx * reach, y + my * reach, 0, x - mx * reach, y - my * reach, 0], i * 6)
  }
  return { positions, indices: lineIndices(count) }
}

/** The triangles of a line depend only on its number of points, and are kept for each. */
const lineIndicesKept = new Map<number, Uint32Array>()
export function lineIndices(count: number) {
  let kept = lineIndicesKept.get(count)
  if (!kept) {
    kept = new Uint32Array(Math.max(0, count - 1) * 6)
    for (let i = 0; i < count - 1; i++) {
      const a = 2 * i
      kept.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6)
    }
    lineIndicesKept.set(count, kept)
  }
  return kept
}

/** Part of the round of an outline, about a middle at `x`. */
const round = (x: number, from: number, to: number, count: number) =>
  arc(0, 0, 1, from, to, count).map((out) => ({ x, out }))

/**
 * The outline of a circle, or of a pill with `half` of straight to each side of the
 * middle, and the direction out of it at each point.
 */
function outline(half: number, segments: number) {
  if (!half) return circle(0, 0, 1, segments).map((out) => ({ x: 0, out }))
  const count = segments / 2 + 1
  return [
    ...round(half, -Math.PI / 2, Math.PI / 2, count),
    ...round(-half, Math.PI / 2, (3 * Math.PI) / 2, count),
  ]
}

/** The outline of a circle or a pill of this radius, ending where it starts. */
export function outlinePoints(half: number, radius: number, segments: number): Point[] {
  const around = outline(half, segments).map(({ x, out }): Point => [
    x + radius * out[0],
    radius * out[1],
  ])
  return [...around, around[0]!]
}

/**
 * A rim of `puckData` made dashed: of its pieces around, `count` in each band, every second
 * run of `run` of them is left out.
 */
export const dashesOf = (indices: Uint32Array, count: number, run: number) =>
  indices.filter((_, i) => Math.floor((Math.floor(i / 6) % count) / run) % 2 === 0)

/**
 * A disc or a pill with some depth and a bevel to its front: `cap` is the front, and
 * `rim` the bevel and the sides. It has no back, as it always faces the camera.
 */
export function puckData(
  half: number,
  radius: number,
  depth: number,
  bevel: number,
  segments: number,
) {
  const around = outline(half, segments)
  const n = around.length
  const front = depth / 2
  const at = (size: number, z: number) =>
    around.map(({ x, out }) => [x + size * out[0], size * out[1], z])
  const cap = {
    positions: new Float32Array(at(radius - bevel, front).flat()),
    indices: new Uint32Array(strip(n)),
  }
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  /** A band around, from one ring to the next, that leans this much to the front. */
  const band = (from: number[][], to: number[][], lean: number) => {
    const first = positions.length / 3
    for (const ring of [from, to]) {
      positions.push(...ring.flat())
      for (const { out } of around)
        normals.push(out[0] * Math.cos(lean), out[1] * Math.cos(lean), Math.sin(lean))
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [first + i, first + ((i + 1) % n)]
      indices.push(a, b, a + n, b, b + n, a + n)
    }
  }
  const shoulder = at(radius, front - bevel)
  band(at(radius, -front), shoulder, 0)
  if (bevel) band(shoulder, at(radius - bevel, front), Math.PI / 4)
  const rim = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  }
  return { cap, rim }
}
