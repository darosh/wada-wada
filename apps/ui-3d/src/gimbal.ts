// A gimbal for the hand at the camera: what the pointer and the wheel ask for is a goal, and the
// camera follows it as a heavy, well oiled mount does, with no jerk: it starts to move gently, and
// comes to rest gently. Each number is a critically damped spring to its goal, solved exactly, so
// that it goes the same however long the frames are. The goal is where the camera ends, as before:
// only the way there is smoothed. The reach goes along its logarithm, as a zoom is by a share.

/** Where the camera looks, and how far it is. */
export interface Aim {
  x: number
  y: number
  reach: number
}

const KEYS = ['x', 'y', 'reach'] as const

/** One step of a critically damped spring: the new value and speed, for `t` seconds, of the time that it takes to settle `smooth`. */
export function damp(value: number, speed: number, goal: number, smooth: number, t: number) {
  const w = 2 / smooth
  const d = value - goal
  const k = speed + w * d
  const e = Math.exp(-w * t)
  return { value: goal + (d + k * t) * e, speed: (speed - w * k * t) * e }
}

export class Gimbal {
  /** The goal, while the camera goes to it. */
  #goal: Aim | undefined
  #speed: Aim = { x: 0, y: 0, reach: 0 }
  readonly #smooth: () => number
  /** A distance and a share of the reach, as little as is no more seen: it settles there. */
  readonly #near: number

  /** `smooth` gives ms: about how long the camera takes to come to its goal, 0 for none. */
  constructor(smooth: () => number, near = 1e-4) {
    this.#smooth = smooth
    this.#near = near
  }

  get moving() {
    return this.#goal !== undefined
  }

  /** A time to glide for a move that the hand does at once (the wheel), until the camera is there. */
  #glide = 0

  /** The next move glides for `ms` at the least, even where there is no gimbal. */
  nudge(ms: number) {
    this.#glide = ms
  }

  /** A time to settle that a long move asks for, so that its speed is kept down, until the camera is there. */
  #slow = 0

  /** The move that is under way takes `ms` to settle at the least: a far one is not fast. */
  slowTo(ms: number) {
    this.#slow = Math.max(this.#slow, ms)
  }

  /** The goal to put the next move on, which is the camera as it is when it has none. */
  aim(now: Aim): Aim {
    this.#goal ??= { ...now }
    return this.#goal
  }

  /**
   * The hand takes the camera while a glide of the keys is still under way (and there is no gimbal):
   * the glide stops where the camera is, so that the hand is followed at once, not smoothed.
   */
  interrupt() {
    if (this.#glide > 0 && this.#smooth() <= 0) this.drop()
  }

  /** Lets go of the goal, when something else takes the camera. */
  drop() {
    this.#goal = undefined
    this.#glide = 0
    this.#slow = 0
    this.#speed = { x: 0, y: 0, reach: 0 }
  }

  /** Goes `ms` on toward the goal: `at` is moved. */
  tick(ms: number, at: Aim) {
    const goal = this.#goal
    if (!goal) return
    const t = Math.min(0.1, ms / 1000)
    // no gimbal: it is there at once
    const smooth =
      Math.max(this.#smooth() > 0 ? Math.max(this.#smooth(), this.#slow) : 0, this.#glide) / 1000
    if (smooth <= 0) return this.#land(goal, at)
    let rest = true
    for (const k of KEYS) {
      const log = k === 'reach'
      const [v, g] = log ? [Math.log(at[k]), Math.log(goal[k])] : [at[k], goal[k]]
      const next = damp(v, this.#speed[k], g, smooth, t)
      this.#speed[k] = next.speed
      at[k] = log ? Math.exp(next.value) : next.value
      const scale = log ? 1 : Math.max(1, at.reach) * 0.01
      if (
        Math.abs(next.value - g) > this.#near * scale ||
        Math.abs(next.speed) > this.#near * scale
      )
        rest = false
    }
    if (rest) this.#land(goal, at)
  }

  #land(goal: Aim, at: Aim) {
    at.x = goal.x
    at.y = goal.y
    at.reach = goal.reach
    this.drop()
  }
}
