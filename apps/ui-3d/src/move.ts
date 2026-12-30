// A move of the camera from where it is, and how fast, to a pose, at rest or not: for each of the
// six numbers of a pose a curve of the fifth degree, with the position, speed and acceleration of the
// start (so it joins what came before without a jump) and a stop, with no acceleration, at the end.
// The reach goes along its logarithm: a zoom is by a share of the size, and is seen so. It gives the
// pose for any time: the same for the same time, however the frames came.

import { turnTo } from './autopilot-math.ts'
import { AUTOPILOT, CAMERA } from './config.ts'
import type { Pose } from './shots.ts'

export const KEYS = ['x', 'y', 'z', 'reach', 'tilt', 'yaw'] as const
export type Key = (typeof KEYS)[number]
/** The speed, and the change of speed, of each number of a pose, in units a second. */
export type Rates = Record<Key, number>

/** The quintic of one number: its start (position, speed, acceleration), and the rest of its terms. */
export interface Curve {
  from: number
  speed: number
  push: number
  c3: number
  c4: number
  c5: number
}

/**
 * The curve from `x0` with speed `v0` and push `a0`, to `x1` after `t` seconds with `v1` and `a1`
 * (at rest, by default).
 */
export function curve(
  x0: number,
  v0: number,
  a0: number,
  x1: number,
  t: number,
  v1 = 0,
  a1 = 0,
): Curve {
  const d = x1 - x0
  const [t2, t3, t4, t5] = [t * t, t ** 3, t ** 4, t ** 5]
  return {
    from: x0,
    speed: v0,
    push: a0,
    c3: (20 * d - (8 * v1 + 12 * v0) * t - (3 * a0 - a1) * t2) / (2 * t3),
    c4: (-30 * d + (14 * v1 + 16 * v0) * t + (3 * a0 - 2 * a1) * t2) / (2 * t4),
    c5: (12 * d - 6 * (v1 + v0) * t - (a0 - a1) * t2) / (2 * t5),
  }
}

export const valueAt = (c: Curve, t: number) =>
  c.from + c.speed * t + (c.push * t * t) / 2 + c.c3 * t ** 3 + c.c4 * t ** 4 + c.c5 * t ** 5
/** Its speed and its push, at `t` seconds. */
export const speedAt = (c: Curve, t: number) =>
  c.speed + c.push * t + 3 * c.c3 * t * t + 4 * c.c4 * t ** 3 + 5 * c.c5 * t ** 4
export const pushAt = (c: Curve, t: number) =>
  c.push + 6 * c.c3 * t + 12 * c.c4 * t * t + 20 * c.c5 * t ** 3

/** A camera move of `ms`. Its start is where it is, with its speed and acceleration; its end is at rest at `to`. */
export class Move {
  readonly ms: number
  readonly to: Pose
  readonly #curves: Record<Key, Curve>

  constructor(from: Pose, to: Pose, speed: Rates, push: Rates, ms: number) {
    this.ms = Math.max(1, ms)
    // the turn is the short way round
    this.to = { ...to, yaw: turnTo(from.yaw, to.yaw) }
    const t = this.ms / 1000
    this.#curves = Object.fromEntries(
      KEYS.map((k) => {
        if (k !== 'reach') return [k, curve(from[k], speed[k], push[k], this.to[k], t)]
        // of the logarithm: its speed is the speed over the reach, and its push has the speed squared taken off
        const [r, v] = [from.reach, speed.reach / from.reach]
        return [k, curve(Math.log(r), v, push.reach / r - v * v, Math.log(this.to.reach), t)]
      }),
    ) as Record<Key, Curve>
  }

  /** The pose `ms` after the start; at and after the end it is the end. */
  at(ms: number): Pose {
    if (ms >= this.ms) return { ...this.to }
    const t = Math.max(0, ms) / 1000
    const at = Object.fromEntries(
      KEYS.map((k) => [k, valueAt(this.#curves[k], t)]),
    ) as unknown as Pose
    return { ...at, reach: Math.exp(at.reach) }
  }
}

/**
 * How long a move takes, in ms. Its fastest moment (1.875 times the mean speed of a curve like this)
 * is held to `AUTOPILOT.move.pace`: reaches a second for the position and the zoom (a share of the
 * size, by its logarithm) together, and degrees for the tilt and the turn: a far shot takes longer,
 * not goes faster.
 * `atLeast` makes a move that is short slow instead, to fill a time.
 */
export function moveMs(from: Pose, to: Pose, atLeast = 0): number {
  const reach = Math.max(CAMERA.minDistance, (from.reach + to.reach) / 2)
  const where = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / reach
  const zoom = Math.abs(Math.log(to.reach / from.reach))
  const turn = Math.hypot(to.tilt - from.tilt, turnTo(from.yaw, to.yaw) - from.yaw)
  const { pace } = AUTOPILOT.move
  const seconds = 2 * Math.max(Math.hypot(where / pace.where, zoom / pace.zoom), turn / pace.turn)
  return Math.max(AUTOPILOT.move.shortest, atLeast, seconds * 1000)
}
