// The outlines of the technical view, in rows with y down: the shape that some boxes make
// when each is grown, as closed loops, with the outer corners rounded, and drawn dashed.
import type { Placed } from './layout.ts'
import { finish, type Steps } from './steps.ts'

export type Point = [number, number]

/**
 * The loops round the boxes, each grown by `pad` rows: one for each island and each hole,
 * going clockwise on the screen round what is inside.
 */
export function loopsOf(boxes: readonly Placed[], pad: number): Point[][] {
  if (!boxes.length) return []
  const grown = boxes.map((b) => ({
    x1: b.x - pad,
    y1: b.y - pad,
    x2: b.x + b.width + pad,
    y2: b.y + b.height + pad,
  }))
  const xs = [...new Set(grown.flatMap((b) => [b.x1, b.x2]))].toSorted((a, b) => a - b)
  const ys = [...new Set(grown.flatMap((b) => [b.y1, b.y2]))].toSorted((a, b) => a - b)
  // which cells of the compressed grid are inside some box
  const [xi, yi] = [new Map(xs.map((x, i) => [x, i])), new Map(ys.map((y, i) => [y, i]))]
  const inside = new Set<number>()
  for (const b of grown)
    for (let i = xi.get(b.x1)!; i < xi.get(b.x2)!; i++)
      for (let j = yi.get(b.y1)!; j < yi.get(b.y2)!; j++) inside.add(i * ys.length + j)
  const filled = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && inside.has(i * ys.length + j)
  const next = new Map<string, Point[]>()
  const key = ([x, y]: Point) => `${x},${y}`
  const side = (a: Point, b: Point) => next.set(key(a), [...(next.get(key(a)) ?? []), b])
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < ys.length - 1; j++) {
      if (!filled(i, j)) continue
      const [x1, x2, y1, y2] = [xs[i]!, xs[i + 1]!, ys[j]!, ys[j + 1]!]
      if (!filled(i, j - 1)) side([x1, y1], [x2, y1])
      if (!filled(i + 1, j)) side([x2, y1], [x2, y2])
      if (!filled(i, j + 1)) side([x2, y2], [x1, y2])
      if (!filled(i - 1, j)) side([x1, y2], [x1, y1])
    }
  const loops: Point[][] = []
  for (const [start, outs] of next) {
    while (outs.length) {
      const first = start.split(',').map(Number) as Point
      const loop: Point[] = [first]
      for (let at = outs.shift()!; key(at) !== start;) {
        loop.push(at)
        const more = next.get(key(at))!
        at = more.shift()!
      }
      loops.push(straight(loop))
    }
  }
  return loops
}

/** Without the points that lie on a straight line between their neighbours. */
function straight(loop: Point[]) {
  return loop.filter((p, i) => {
    const [a, b] = [loop.at(i - 1)!, loop[(i + 1) % loop.length]!]
    return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0
  })
}

/** A box grown by `pad`, as a loop. */
export const boxLoop = (b: Placed, pad: number): Point[] => [
  [b.x - pad, b.y - pad],
  [b.x + b.width + pad, b.y - pad],
  [b.x + b.width + pad, b.y + b.height + pad],
  [b.x - pad, b.y + b.height + pad],
]

/**
 * A closed loop as a line, with the corners that turn outwards cut round by `radius`, or
 * less on short sides. The corners that turn inwards are round by `inner`, or stay as they are.
 */
export function rounded(loop: readonly Point[], radius: number, samples = 6, inner = 0): Point[] {
  const line: Point[] = []
  const n = loop.length
  for (const [i, p] of loop.entries()) {
    const [a, b] = [loop[(i + n - 1) % n]!, loop[(i + 1) % n]!]
    const [d1, d2] = [unit(a, p), unit(p, b)]
    const sign = d1[0] * d2[1] - d1[1] * d2[0] > 0 ? 1 : -1
    const r = Math.min(sign > 0 ? radius : inner, dist(a, p) / 2, dist(p, b) / 2)
    if (r <= 0) {
      line.push(p)
      continue
    }
    const from: Point = [p[0] - d1[0] * r, p[1] - d1[1] * r]
    const centre: Point = [from[0] + d2[0] * r, from[1] + d2[1] * r]
    const start = Math.atan2(from[1] - centre[1], from[0] - centre[0])
    for (let k = 0; k <= samples; k++) {
      const angle = start + sign * (k / samples) * (Math.PI / 2)
      line.push([centre[0] + r * Math.cos(angle), centre[1] + r * Math.sin(angle)])
    }
  }
  return line
}

const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
const unit = (a: Point, b: Point): Point => {
  const d = dist(a, b)
  return d ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [0, 0]
}

/** The dashes along a closed line, as pairs of points: `dash` long, `gap` apart. */
export function dashed(
  loop: readonly Point[],
  dash: number,
  gap: number,
  phase = 0,
): [Point, Point][] {
  const out: [Point, Point][] = []
  let travelled = phase
  const period = dash + gap
  const at = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ]
  for (const [i, a] of loop.entries()) {
    const b = loop[(i + 1) % loop.length]!
    const length = dist(a, b)
    if (!length) continue
    // cut the piece at the ends of the dashes that it holds
    let from = 0
    while (from < length) {
      const at0 = (((travelled + from) % period) + period) % period
      // never a step too small to move: the phase is a sum of floats, and may fall just short of an end
      const step = Math.max(1e-6, at0 < dash ? dash - at0 : period - at0)
      const to = Math.min(length, from + step)
      if (at0 < dash) out.push([at(a, b, from / length), at(a, b, to / length)])
      from = to
    }
    travelled += length
  }
  return out
}

/** A rectangle in rows. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Raster {
  w: number
  h: number
}

/** Grows what is set by `r` cells (`keep` 1), or shrinks it (`keep` 0), with a square. */
export function* sweepSteps(
  grid: Uint8Array,
  { w, h }: Raster,
  r: number,
  keep: 0 | 1,
): Steps<Uint8Array> {
  function* pass(
    from: Uint8Array,
    length: number,
    stride: number,
    lines: number,
    lineStride: number,
  ): Steps<Uint8Array> {
    const to = new Uint8Array(w * h)
    // how many cells are set up to each, so that any stretch of them is counted at once
    const counted = new Int32Array(length + 1)
    for (let l = 0; l < lines; l++) {
      if (l % 32 === 0) yield
      for (let k = 0; k < length; k++)
        counted[k + 1] = counted[k]! + (from[l * lineStride + k * stride] === keep ? 1 : 0)
      for (let i = 0; i < length; i++) {
        const hit = counted[Math.min(length, i + r + 1)]! - counted[Math.max(0, i - r)]! > 0 ? 1 : 0
        to[l * lineStride + i * stride] = keep ? hit : 1 - hit
      }
    }
    return to
  }
  const across = yield* pass(grid, w, 1, h, w)
  return yield* pass(across, h, w, w, 1)
}

/** At once. */
export const sweep = (grid: Uint8Array, size: Raster, r: number, keep: 0 | 1) =>
  finish(sweepSteps(grid, size, r, keep))

/** The cells that the outside does not reach, as groups of cells. */
function holesOf(shape: Uint8Array, { w, h }: Raster) {
  const seen = new Uint8Array(w * h)
  const fill = (start: number[]) => {
    const found: number[] = []
    const todo = start.filter((i) => !shape[i] && !seen[i])
    for (const i of todo) seen[i] = 1
    while (todo.length) {
      const i = todo.pop()!
      found.push(i)
      const [x, y] = [i % w, Math.floor(i / w)]
      for (const n of [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ]) {
        if (n < 0 || shape[n] || seen[n]) continue
        seen[n] = 1
        todo.push(n)
      }
    }
    return found
  }
  const edge: number[] = []
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x)
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1)
  fill(edge)
  const holes: number[][] = []
  for (let i = 0; i < w * h; i++) if (!shape[i] && !seen[i]) holes.push(fill([i]))
  return holes
}

/** Rectangles for what is set: runs along x, joined with the same run in the row below. */
function rectsOf(shape: Uint8Array, { w, h }: Raster, ox: number, oy: number, cell: number) {
  const out: Rect[] = []
  let open = new Map<string, Rect>()
  for (let y = 0; y < h; y++) {
    const now = new Map<string, Rect>()
    for (let x = 0; x < w; x++) {
      if (!shape[y * w + x]) continue
      let end = x
      while (end < w && shape[y * w + end]) end++
      const key = `${x},${end}`
      const above = open.get(key)
      const rect = above ?? {
        x: ox + x / cell,
        y: oy + y / cell,
        width: (end - x) / cell,
        height: 0,
      }
      rect.height += 1 / cell
      if (!above) out.push(rect)
      now.set(key, rect)
      x = end
    }
    open = now
  }
  return out
}

const smoothedKept = new Map<string, Rect[]>()

/** At once. */
export const smoothed = (
  boxes: readonly Rect[],
  pad: number,
  close: number,
  others: readonly Rect[],
) => finish(smoothedSteps(boxes, pad, close, others))

/** The same, kept for the same boxes: building the boxes again after nothing changed is not slow. */
export function* smoothedSteps(
  boxes: readonly Rect[],
  pad: number,
  close: number,
  others: readonly Rect[],
): Steps<Rect[]> {
  const key = JSON.stringify([boxes, pad, close, others])
  let found = smoothedKept.get(key)
  if (!found) {
    found = yield* smoothedNow(boxes, pad, close, others)
    if (smoothedKept.size >= 200) smoothedKept.clear()
    smoothedKept.set(key, found)
  }
  return found
}

/**
 * The shape of boxes that are grown by `pad`, as rectangles, with what makes it noisy taken
 * out: dents narrower than `close` rows are filled, and so are holes that none of the
 * `others` stands in. Works on a raster of quarter rows.
 */
function* smoothedNow(
  boxes: readonly Rect[],
  pad: number,
  close: number,
  others: readonly Rect[],
): Steps<Rect[]> {
  if (!boxes.length) return []
  // quarter rows: a padding of a quarter or a half row lies on the raster
  const cell = 4
  // cells: dilating by half the width of a dent on each side closes it
  const r = Math.round((close * cell) / 2)
  const margin = Math.ceil(close)
  const grown = boxes.map((b) => [b.x - pad, b.y - pad, b.x + b.width + pad, b.y + b.height + pad])
  const ox = Math.floor(Math.min(...grown.map((g) => g[0]!))) - margin
  const oy = Math.floor(Math.min(...grown.map((g) => g[1]!))) - margin
  const size = {
    w: (Math.ceil(Math.max(...grown.map((g) => g[2]!))) - ox + margin) * cell + 2,
    h: (Math.ceil(Math.max(...grown.map((g) => g[3]!))) - oy + margin) * cell + 2,
  }
  const { w, h } = size
  const paint = (grid: Uint8Array, [x1, y1, x2, y2]: number[]) => {
    const [ya, yb] = [
      Math.max(0, Math.round((y1! - oy) * cell)),
      Math.min(h, Math.round((y2! - oy) * cell)),
    ]
    const [xa, xb] = [
      Math.max(0, Math.round((x1! - ox) * cell)),
      Math.min(w, Math.round((x2! - ox) * cell)),
    ]
    // a box off the raster has nothing to paint: a negative end would count from the back
    if (xb > xa) for (let y = ya; y < yb; y++) grid.fill(1, y * w + xa, y * w + xb)
  }
  const own = new Uint8Array(w * h)
  for (const g of grown) paint(own, g)
  const blocked = new Uint8Array(w * h)
  for (const o of others) paint(blocked, [o.x, o.y, o.x + o.width, o.y + o.height])
  // what closing adds keeps as far from other boxes as the padding is, so it does not hug them
  const clear = new Uint8Array(w * h)
  for (const o of others)
    paint(clear, [o.x - pad, o.y - pad, o.x + o.width + pad, o.y + o.height + pad])
  yield
  const closed = r ? yield* sweepSteps(yield* sweepSteps(own, size, r, 1), size, r, 0) : own
  yield
  const shape = closed.map((on, i) => (own[i] || (on && !clear[i]) ? 1 : 0))
  const holes = holesOf(shape, size)
  yield
  for (const hole of holes) if (!hole.some((i) => blocked[i])) for (const i of hole) shape[i] = 1
  return rectsOf(shape, size, ox, oy, cell)
}

/** How long a closed line is. */
export const lengthOf = (loop: readonly Point[]) =>
  loop.map((p, i) => dist(p, loop[(i + 1) % loop.length]!)).reduce((a, b) => a + b, 0)
