// A path of the camera through poses, one after the other, each in a time of its own: the camera
// does not stop at one on the way. For each number of a pose, each part of the path is a curve of
// the fifth degree (`move.ts`) whose speed at a pose is the mean of the speeds of the parts on each
// side of it, and which has no push there: speed and push do not jump anywhere, and it starts and
// ends at rest. A scenario that flies the camera through poses is this; it is the gimbal that smooths
// a list of poses. The reach goes along its logarithm.

import { turnTo } from './autopilot-math.ts'
import { curve, KEYS, pushAt, speedAt, valueAt, type Curve, type Key, type Rates } from './move.ts'
import type { Pose } from './shots.ts'

/** A pose on the path, and how long the way to it from the one before takes, in ms. */
export interface Stop {
  pose: Pose
  ms: number
}

interface Part {
  /** In ms from the start: where the part begins and ends. */
  begin: number
  end: number
  curves: Record<Key, Curve>
}

/** The numbers of a pose as the path goes along them: the reach as its logarithm. */
const along = (pose: Pose, k: Key) => (k === 'reach' ? Math.log(pose.reach) : pose[k])

export class Flight {
  readonly ms: number
  readonly stops: readonly Stop[]
  readonly #parts: Part[] = []

  /** From `start`, which the camera has the `speed` and `push` of, through the stops, to rest at the last. */
  constructor(start: Pose, speed: Rates, push: Rates, stops: readonly Stop[]) {
    // the turns are the short way round, one after the other
    let yaw = start.yaw
    this.stops = stops.map((s) => ({
      pose: { ...s.pose, yaw: (yaw = turnTo(yaw, s.pose.yaw)) },
      ms: Math.max(1, s.ms),
    }))
    const times = [0]
    for (const s of this.stops) times.push(times.at(-1)! + s.ms)
    this.ms = times.at(-1)!
    const poses = [start, ...this.stops.map((s) => s.pose)]
    const tracks = Object.fromEntries(
      KEYS.map((k) => {
        const values = poses.map((p) => along(p, k))
        const rates = this.#rates(values, times)
        // the start has the speed and the push that the camera has, in the units of the track
        rates.speed[0] = k === 'reach' ? speed.reach / start.reach : speed[k]
        rates.push[0] =
          k === 'reach' ? push.reach / start.reach - (speed.reach / start.reach) ** 2 : push[k]
        return [k, { values, ...rates }]
      }),
    ) as Record<Key, { values: number[]; speed: number[]; push: number[] }>
    for (let i = 0; i < this.stops.length; i++) {
      const t = (times[i + 1]! - times[i]!) / 1000
      this.#parts.push({
        begin: times[i]!,
        end: times[i + 1]!,
        curves: Object.fromEntries(
          KEYS.map((k) => {
            const tr = tracks[k]
            return [
              k,
              curve(
                tr.values[i]!,
                tr.speed[i]!,
                tr.push[i]!,
                tr.values[i + 1]!,
                t,
                tr.speed[i + 1]!,
                tr.push[i + 1]!,
              ),
            ]
          }),
        ) as Record<Key, Curve>,
      })
    }
  }

  /**
   * The speed at each pose of a track (`values` at `times`, in ms), in units a second: the mean of the
   * speeds on each side weighted by the other side's time, none where the track turns round, and none at the
   * ends. The push is none at each (the start is overwritten by the caller). A track that is level on
   * one side goes on a little past its pose, as a camera does when it does not stop at each.
   */
  #rates(values: number[], times: number[]) {
    const n = values.length
    const speed = Array.from({ length: n }, () => 0)
    for (let i = 1; i < n - 1; i++) {
      const [h0, h1] = [(times[i]! - times[i - 1]!) / 1000, (times[i + 1]! - times[i]!) / 1000]
      const [a, b] = [(values[i]! - values[i - 1]!) / h0, (values[i + 1]! - values[i]!) / h1]
      speed[i] = a * b < 0 ? 0 : (a * h1 + b * h0) / (h0 + h1)
    }
    return { speed, push: Array.from({ length: n }, () => 0) }
  }

  #part(ms: number) {
    const at = Math.min(this.ms, Math.max(0, ms))
    return this.#parts.find((p) => at <= p.end) ?? this.#parts.at(-1)!
  }

  /** The pose `ms` after the start; at and after the end it is the last. */
  at(ms: number): Pose {
    const part = this.#part(ms)
    const t = (Math.min(this.ms, Math.max(0, ms)) - part.begin) / 1000
    const v = (k: Key) => valueAt(part.curves[k], t)
    return {
      x: v('x'),
      y: v('y'),
      z: v('z'),
      reach: Math.exp(v('reach')),
      tilt: v('tilt'),
      yaw: v('yaw'),
    }
  }

  /** How fast each number goes `ms` after the start, in units a second, and what that changes by. */
  rates(ms: number): { speed: Rates; push: Rates } {
    const part = this.#part(ms)
    const t = (Math.min(this.ms, Math.max(0, ms)) - part.begin) / 1000
    const reach = Math.exp(valueAt(part.curves.reach, t))
    const out = { speed: {} as Rates, push: {} as Rates }
    for (const k of KEYS) {
      const [v, a] = [speedAt(part.curves[k], t), pushAt(part.curves[k], t)]
      // of the logarithm back to the reach: r' = r L', r'' = r (L'' + L'^2)
      out.speed[k] = k === 'reach' ? reach * v : v
      out.push[k] = k === 'reach' ? reach * (a + v * v) : a
    }
    return out
  }
}
