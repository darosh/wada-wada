// The maths of the autopilot, apart from the camera: springs, turns, a seeded random and a path.

export interface Spring {
  value: number
  /** Units a second. */
  speed: number
}

/**
 * Moves a critically damped spring on by `ms`: it comes to the target as fast as it can without
 * passing it, and is exact for any step. `omega` is in 1/s: the larger, the stiffer.
 */
export function stepSpring(s: Spring, target: number, omega: number, ms: number) {
  const t = ms / 1000
  const off = s.value - target
  const c = s.speed + omega * off
  const decay = Math.exp(-omega * t)
  s.value = target + (off + c * t) * decay
  s.speed = (c - omega * (off + c * t)) * decay
}

/** `to`, moved by whole turns (degrees) so that going there from `from` is the shorter way. */
export function turnTo(from: number, to: number) {
  let d = (((to - from) % 360) + 360) % 360
  if (d > 180) d -= 360
  return from + d
}

/** A random number generator (mulberry32) that gives the same numbers for a seed, from 0 up to 1. */
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One of the items, by weight; `undefined` when none has any. */
export function pickWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  random: () => number,
): T | undefined {
  const weights = items.map((item) => Math.max(0, weight(item)))
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (!(total > 0)) return undefined
  const at = random() * total
  let seen = 0
  for (const [i, w] of weights.entries()) {
    seen += w
    if (w > 0 && at < seen) return items[i]
  }
  return items[weights.findLastIndex((w) => w > 0)]
}

interface Point {
  x: number
  y: number
  z: number
}

/** A smooth path through the points, a Catmull-Rom spline, at `u` from 0 to 1. The ends are held. */
export function splineAt(points: readonly Point[], u: number): Point {
  const last = points.length - 1
  if (last <= 0) return { ...points[0]! }
  const at = Math.min(1, Math.max(0, u)) * last
  const i = Math.min(last - 1, Math.floor(at))
  const t = at - i
  const [p0, p1, p2, p3] = [
    points[Math.max(0, i - 1)]!,
    points[i]!,
    points[i + 1]!,
    points[Math.min(last, i + 2)]!,
  ]
  const axis = (key: keyof Point) => {
    const [a, b, c, d] = [p0[key], p1[key], p2[key], p3[key]]
    return (
      0.5 *
      (2 * b +
        (c - a) * t +
        (2 * a - 5 * b + 4 * c - d) * t * t +
        (3 * b - a - 3 * c + d) * t * t * t)
    )
  }
  return { x: axis('x'), y: axis('y'), z: axis('z') }
}
