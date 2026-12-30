// Easing curves and a value that glides to another one. Which curve and how long each
// movement takes is in `MOTION` of `config.ts`.

import { damp } from './gimbal.ts'

/** From 0 to 1, in 0 to 1. */
const curves = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  outQuart: (t: number) => 1 - (1 - t) ** 4,
  outExpo: (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
}

export type EaseName = keyof typeof curves

export const ease = (name: EaseName, t: number) => curves[name](Math.min(1, Math.max(0, t)))

/** A number that glides to the one it is given, when given a time. */
export class Glide {
  value: number
  #from: number
  #to: number
  #ms = 0
  #spent = 0
  #curve: EaseName = 'outCubic'
  /** While it follows as a gimbal does (`follow`): the time it takes to settle, in seconds, and its speed. */
  #smooth = 0
  #speed = 0

  constructor(value = 0) {
    this.value = this.#from = this.#to = value
  }

  get target() {
    return this.#to
  }

  get moving() {
    return this.value !== this.#to
  }

  /** Starts from where it is now. */
  to(target: number, { ms, ease: curve }: { ms: number; ease: EaseName }) {
    if (target === this.#to && !this.#smooth) return
    this.#smooth = 0
    this.#speed = 0
    this.#from = this.value
    this.#to = target
    this.#ms = ms
    this.#spent = 0
    this.#curve = curve
    if (ms <= 0) this.value = target
  }

  /** Goes to the target as a gimbal: a critically damped spring, which takes about `ms` to settle, and goes on from the speed it has. */
  follow(target: number, ms: number) {
    this.#to = target
    this.#smooth = ms / 1000
  }

  /** At once. */
  jump(value: number) {
    this.#smooth = this.#speed = 0
    this.value = this.#from = this.#to = value
  }

  /** Moves on by `ms`; says whether the value changed. */
  tick(ms: number) {
    if (!this.moving) return false
    if (this.#smooth > 0) {
      const next = damp(this.value, this.#speed, this.#to, this.#smooth, Math.min(0.1, ms / 1000))
      const near = Math.abs(next.value - this.#to) < 0.01 && Math.abs(next.speed) < 0.05
      this.value = near ? this.#to : next.value
      this.#speed = near ? 0 : next.speed
      if (near) this.#smooth = 0
      return true
    }
    this.#spent += ms
    const t = this.#ms > 0 ? this.#spent / this.#ms : 1
    this.value = t >= 1 ? this.#to : this.#from + (this.#to - this.#from) * ease(this.#curve, t)
    return true
  }
}
