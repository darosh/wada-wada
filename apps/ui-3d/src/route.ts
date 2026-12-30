// The path of a link: a plain curve where the ports face each other and nothing is
// in the way, and otherwise round the circles that touch the sides of the cells.
import { createHeap } from './heap.ts'
import { BALL, GRID, ROUTE } from './config.ts'
import { heightAlong, linkCurve, type Vec3 } from './line.ts'

const ROUND = (GRID.cell * Math.sqrt(3)) / 2

/**
 * How far from a node a link can still be changed by it, being in the way or not: the
 * radius of the circle round it that a path keeps out of, and the clearance of a direct curve.
 */
export const REACH = Math.max(ROUND, BALL.clear, ROUTE.dip) + 0.1
type Point = { x: number; y: number }

/** One end of a link. */
export interface End {
  at: Vec3
  /** The direction out of the node, in radians. */
  angle: number
  /** Of its node. */
  center: Point
}

const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9
const length = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/** The size of a turn, taken the shorter way round. */
const off = (angle: number) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))

/** Whether both ports look more or less at each other. */
function isFacing(a: End, b: End) {
  const chord = Math.atan2(b.at[1] - a.at[1], b.at[0] - a.at[0])
  return off(a.angle - chord) <= ROUTE.away && off(b.angle + Math.PI - chord) <= ROUTE.away
}

/** Whether a curve touches no ball but where it comes out of its own two. */
function isClear(curve: Vec3[], a: End, b: End, centers: Point[]) {
  const dips = ({ center }: End) =>
    curve.some((p) => Math.hypot(p[0] - center.x, p[1] - center.y, p[2]) < ROUTE.dip)
  if (dips(a) || dips(b)) return false
  const xs = curve.map((p) => p[0])
  const ys = curve.map((p) => p[1])
  // only the balls near the box of the curve can be touched
  return crowdOf(centers).every(
    Math.min(...xs) - BALL.clear,
    Math.max(...xs) + BALL.clear,
    Math.min(...ys) - BALL.clear,
    Math.max(...ys) + BALL.clear,
    (c) =>
      same(c, a.center) ||
      same(c, b.center) ||
      curve.every((p) => Math.hypot(p[0] - c.x, p[1] - c.y, p[2]) >= BALL.clear),
  )
}

/** The distance along a line to each of its points. */
function distances(points: Vec3[]) {
  const result = [0]
  for (let i = 1; i < points.length; i++)
    result.push(result[i - 1]! + length(points[i - 1]!, points[i]!))
  return result
}

const TURN = 2 * Math.PI

/** A circle that a link can run along, one way round. */
interface Wheel extends Point {
  r: number
  /** 1 is anticlockwise. */
  turn: 1 | -1
}

/** The straight piece that leaves one wheel and meets the next, without a corner at either. */
interface Straight {
  from: Point
  to: Point
  /** In radians. */
  heading: number
  size: number
}

function tangent(a: Wheel, b: Wheel): Straight | undefined {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const aside = b.turn * b.r - a.turn * a.r
  const square = dx * dx + dy * dy - aside * aside
  // one wheel inside the other, or two that are the same
  if (square < -1e-9 || Math.hypot(dx, dy) < 1e-6) return
  const size = Math.sqrt(Math.max(0, square))
  const heading = Math.atan2(dy, dx) - Math.atan2(aside, size)
  const on = ({ x, y, r, turn }: Wheel) => ({
    x: x + turn * r * Math.sin(heading),
    y: y - turn * r * Math.cos(heading),
  })
  return { from: on(a), to: on(b), heading, size }
}

/** How far round a wheel it is from one heading to another. */
const sweep = ({ turn }: Wheel, from: number, to: number) => {
  const angle = (((turn * (to - from)) % TURN) + TURN) % TURN
  return angle > TURN - 1e-6 ? 0 : angle
}

/** The two bends that take a link into the port of an end, heading this way at the port. */
function bends({ at, angle, center }: End, heading: number): Wheel[] {
  // far enough out that a bend just touches the circle round its own node
  const out = Math.sqrt(ROUND * ROUND - 2 * ROUND * ROUTE.bend)
  const lead = Math.max(0, out - Math.hypot(at[0] - center.x, at[1] - center.y))
  return ([1, -1] as const).map((turn) => ({
    x: at[0] + lead * Math.cos(angle) - turn * ROUTE.bend * Math.sin(heading),
    y: at[1] + lead * Math.sin(angle) + turn * ROUTE.bend * Math.cos(heading),
    r: ROUTE.bend,
    turn,
  }))
}

/**
 * The circles round the nodes, ordered by x, so that the ones near a piece are found
 * without a look at them all.
 */
class Crowd {
  readonly sorted: Point[]
  readonly xs: number[]

  constructor(centers: Point[]) {
    this.sorted = centers.toSorted((a, b) => a.x - b.x)
    this.xs = this.sorted.map((c) => c.x)
  }

  /** Whether `test` holds for each center in the box, and stops at the first that it does not. */
  every(low: number, high: number, bottom: number, top: number, test: (c: Point) => boolean) {
    const { sorted, xs } = this
    let [lo, hi] = [0, xs.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (xs[mid]! < low) lo = mid + 1
      else hi = mid
    }
    for (let i = lo; i < sorted.length && xs[i]! <= high; i++) {
      const c = sorted[i]!
      if (c.y >= bottom && c.y <= top && !test(c)) return false
    }
    return true
  }
}

const crowds = new WeakMap<Point[], Crowd>()

/** The same list of centers is asked about for every link: it is ordered once. */
function crowdOf(centers: Point[]): Crowd {
  let crowd = crowds.get(centers)
  if (!crowd) {
    crowd = new Crowd(centers)
    crowds.set(centers, crowd)
  }
  return crowd
}

/** Whether a piece of the line from one point to another stays out of the circle of one center. */
function distance(c: Point, from: Point, to: Point) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const square = dx * dx + dy * dy
  const t = square ? ((c.x - from.x) * dx + (c.y - from.y) * dy) / square : 0
  const near = Math.max(0, Math.min(1, t))
  const gap = Math.hypot(c.x - from.x - near * dx, c.y - from.y - near * dy)
  return { gap, t }
}

/**
 * Whether a straight piece stays out of the circles round the nodes. It can be
 * inside the circle of its own end, as long as it goes away from that node.
 */
function passes({ from, to }: Straight, crowd: Crowd, leaving?: Point, meeting?: Point) {
  // a circle that is further than its radius from the box of the piece is no obstacle
  return crowd.every(
    Math.min(from.x, to.x) - ROUND,
    Math.max(from.x, to.x) + ROUND,
    Math.min(from.y, to.y) - ROUND,
    Math.max(from.y, to.y) + ROUND,
    (c) => {
      const { gap, t } = distance(c, from, to)
      if (gap >= ROUND - 0.005) return true
      if (gap < ROUTE.dip) return false
      return (
        (!!leaving && same(c, leaving) && t <= 1e-6) ||
        (!!meeting && same(c, meeting) && t >= 1 - 1e-6)
      )
    },
  )
}

/** An arc of a wheel, as points close enough to look round. */
function arc(wheel: Wheel, from: number, angle: number): Vec3[] {
  const count = Math.ceil(angle / ROUTE.step)
  return Array.from({ length: count + 1 }, (_, i) => {
    const heading = from + wheel.turn * (count ? (angle * i) / count : 0)
    return [
      wheel.x + wheel.turn * wheel.r * Math.sin(heading),
      wheel.y - wheel.turn * wheel.r * Math.cos(heading),
      0,
    ]
  })
}

/** A straight piece as points `SPACING` apart, so that its ends can be shifted. */
function line({ from, to, size }: Straight): Vec3[] {
  const count = Math.max(1, Math.ceil(size / ROUTE.spacing))
  return Array.from({ length: count + 1 }, (_, i) =>
    mix([from.x, from.y, 0], [to.x, to.y, 0], i / count),
  )
}

/**
 * The shortest way from one port to the other that runs only straight and round
 * the circles that touch the sides of the cells with nodes in them.
 */
function around(a: End, b: End, centers: Point[]): Vec3[] | undefined {
  const into = b.angle + Math.PI
  const starts = bends(a, a.angle)
  const goals = bends(b, into)
  const rounds = centers.flatMap(({ x, y }) =>
    ([1, -1] as const).map((turn): Wheel => ({ x, y, r: ROUND, turn })),
  )
  const wheels = [...starts, ...rounds, ...goals]
  const crowd = crowdOf(centers)
  const isStart = (i: number) => i < starts.length
  const isGoal = (i: number) => i >= wheels.length - goals.length

  const found = new Map<number, Straight | null>()
  const between = (i: number, j: number) => {
    const key = i * wheels.length + j
    let straight = found.get(key)
    if (straight === undefined) {
      const t = tangent(wheels[i]!, wheels[j]!)
      const clear =
        t && passes(t, crowd, isStart(i) ? a.center : undefined, isGoal(j) ? b.center : undefined)
      straight = clear ? t : null
      found.set(key, straight)
    }
    return straight
  }

  interface Step {
    /** The wheel that this step ends on, and the heading there. */
    wheel: number
    heading: number
    cost: number
    /** The cost and the least that can still be to come. */
    rank: number
    straight?: Straight
    before?: Step
    done?: boolean
  }
  const open = createHeap<Step>()
  for (const wheel of starts.keys()) open.push({ wheel, heading: a.angle, cost: 0, rank: 0 })
  // a bend and its lead can end a little short of the straight distance
  const left = ({ x, y }: Point) => Math.max(0, Math.hypot(x - b.at[0], y - b.at[1]) - 0.4)
  // the cheapest way yet from one wheel on to another
  const best = new Map<number, number>()
  const seen = new Set<number>()
  for (let step = open.pop(); step; step = open.pop()) {
    if (step.done) return drawn(step, wheels, a, b)
    const { wheel: i, heading } = step
    const key = (step.before?.wheel ?? i) * wheels.length + i
    if (seen.has(key)) continue
    seen.add(key)
    const here = wheels[i]!
    if (isGoal(i)) {
      const angle = sweep(here, heading, into)
      // more than half way round would be a loop
      if (angle > Math.PI) continue
      const cost = step.cost + angle * here.r
      open.push({ ...step, cost, rank: cost, done: true })
      continue
    }
    for (let j = starts.length; j < wheels.length; j++) {
      const straight = j === i ? null : between(i, j)
      if (!straight) continue
      const angle = sweep(here, heading, straight.heading)
      if (isStart(i) && angle > Math.PI) continue
      const cost = step.cost + angle * here.r + straight.size
      const onward = i * wheels.length + j
      if ((best.get(onward) ?? Infinity) <= cost) continue
      best.set(onward, cost)
      const rank = cost + left(straight.to)
      open.push({ wheel: j, heading: straight.heading, cost, rank, straight, before: step })
    }
  }
}

/** The points of the way that ends with this step. */
function drawn(last: { wheel: number; heading: number }, wheels: Wheel[], a: End, b: End) {
  interface Step {
    wheel: number
    heading: number
    straight?: Straight
    before?: Step
  }
  const steps: Step[] = []
  for (let at: Step | undefined = last; at; at = at.before) steps.unshift(at)
  const points: Vec3[] = [a.at]
  const add = (more: Vec3[]) => {
    for (const p of more) if (length(points.at(-1)!, p) > 1e-6) points.push(p)
  }
  for (const [i, step] of steps.entries()) {
    const wheel = wheels[step.wheel]!
    const out = steps[i + 1]?.straight?.heading ?? b.angle + Math.PI
    add(arc(wheel, step.heading, sweep(wheel, step.heading, out)))
    const next = steps[i + 1]?.straight
    if (next) add(line(next))
  }
  // the last point is the port itself
  if (length(points.at(-1)!, b.at) < 1e-6) points.pop()
  points.push(b.at)
  return points
}

/** The centers of the nodes inside the ellipse of the points whose distances to two points add up to `sum`. */
function inside(centers: Point[], a: Vec3, b: Vec3, sum: number) {
  const half = sum / 2
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const found: Point[] = []
  crowdOf(centers).every(mx - half, mx + half, my - half, my + half, (c) => {
    if (Math.hypot(c.x - a[0], c.y - a[1]) + Math.hypot(c.x - b[0], c.y - b[1]) <= sum)
      found.push(c)
    return true
  })
  return found
}

/**
 * The shortest way round, from the nodes near the ends only. A path that is no longer than
 * `bound` stays inside the ellipse of the points that are `bound` away from the ends added
 * up, and is blocked only by a node within the radius of a circle from it: so the nodes
 * inside that ellipse, a little wider, decide, and the rest cannot change it. A way that is
 * longer is looked for again with more nodes, up to all of them.
 */
function nearest(a: End, b: End, centers: Point[]) {
  const gap = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1])
  for (let bound = gap * 1.3 + 8 * ROUND; ; bound *= 2) {
    const near = inside(centers, a.at, b.at, bound + 4 * ROUND)
    const way = around(a, b, near)
    if (near.length === centers.length || (way && wayLength(way) * 1.01 <= bound)) return way
  }
}

const wayLength = (points: Vec3[]) => distances(points).at(-1)!

/** The path from one end to the other, past nodes at `centers`. `routed` when it goes around. */
export function pathBetween(a: End, b: End, centers: Point[]): { points: Vec3[]; routed: boolean } {
  const direct = linkCurve(a.at, a.angle, b.at, b.angle, 32)
  if (isFacing(a, b) && isClear(direct, a, b, centers)) return { points: direct, routed: false }
  const way = nearest(a, b, centers)
  return way
    ? { points: heightAlong(way, a.at[2], b.at[2]), routed: true }
    : { points: direct, routed: false }
}

/** Moves the two ends of a path, and less of it the further from them. */
export function shifted(points: Vec3[], first: Vec3, last: Vec3): Vec3[] {
  const along = distances(points)
  const total = along.at(-1)!
  const fade = Math.min(0.8 * GRID.cell, total) || 1
  const weight = (at: number) => {
    const t = Math.max(0, 1 - at / fade)
    return t * t * (3 - 2 * t)
  }
  return points.map((p, i) => {
    const [one, two] = [weight(along[i]!), weight(total - along[i]!)]
    return [
      p[0] + one * first[0] + two * last[0],
      p[1] + one * first[1] + two * last[1],
      p[2] + one * first[2] + two * last[2],
    ]
  })
}
