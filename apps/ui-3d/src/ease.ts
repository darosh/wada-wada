// Easing curves and a value that glides to another one. Which curve and how long each
// movement takes is in `MOTION` of `config.ts`.

import { damp } from './gimbal.ts'

/** From 0 to 1, in 0 to 1. */
export const curves = {
  // Baseline
  linear: (t: number) => t,

  // Original
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  outQuart: (t: number) => 1 - (1 - t) ** 4,
  outExpo: (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),

  // 3D-friendly accelerations & settles
  outQuint: (t: number) => 1 - (1 - t) ** 5,
  inOutQuint: (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  smoothStep: (t: number) => t * t * (3 - 2 * t),
  smootherStep: (t: number) => t * t * t * (t * (t * 6 - 15) + 10),

  // Overshoot & tactile detents (keep amplitude subtle in 3D to avoid nausea)
  outBack: (t: number, s = 1.35) => {
    const u = t - 1
    return 1 + (s + 1) * u ** 3 + s * u ** 2
  },
  inOutBack: (t: number, s = 1.25) => {
    const c = s * 1.525
    return t < 0.5
      ? ((2 * t) ** 2 * ((c + 1) * 2 * t - c)) / 2
      : ((2 * t - 2) ** 2 * ((c + 1) * (t * 2 - 2) + c) + 2) / 2
  },

  // Damped spring-like settle (good for radial menus / snapped gizmos)
  outElasticSoft: (t: number) => {
    if (t === 0 || t === 1) return t
    return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3.6)) + 1
  },

  // Heavy physical stop (good for drawer/modal slam or collision)
  outBounce: (t: number) => {
    const n1 = 7.5625
    const d1 = 2.75
    if (t < 1 / d1) return n1 * t * t
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375
    return n1 * (t -= 2.625 / d1) * t + 0.984375
  },

  // Camera / orbit transitions (gentle takeoff, long glide, zero snap)
  cameraGlide: (t: number) => {
    const base = t * t * t * (t * (t * 6 - 15) + 10)
    return base * 0.82 + (1 - (1 - t) ** 2) * 0.18
  },

  // Asymmetric 3D UI reveal (fast enter, lingering tail)
  panelReveal: (t: number) => 1 - (1 - t) ** 3.6,
  panelDismiss: (t: number) => t ** 2.6,

  // Stepped / quantized rotation (turntables, dials, rack detents)
  stepped: (t: number, steps = 6, blend = 0.25) => {
    const q = Math.floor(t * steps) / steps
    return t * (1 - blend) + q * blend
  },
} satisfies Record<string, (t: number, ...args: number[]) => number>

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
