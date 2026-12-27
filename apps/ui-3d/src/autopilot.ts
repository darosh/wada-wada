// The autopilot: films the patch by itself. It picks a shot (`shots.ts`) after a shot and moves the
// camera to each with springs, so that it starts and ends slowly. It only works out a pose; the view
// puts the camera there.
import type { NodeLive } from '@wada-wada/graph'
import { ActivityReader } from './activity.ts'
import { seeded, splineAt, stepSpring, turnTo, type Spring } from './autopilot-math.ts'
import { AUTOPILOT, CAMERA, TILT } from './config.ts'
import { ease } from './ease.ts'
import { pickShot, type Pose, type Shot, type ShotKind, type Spot } from './shots.ts'

/** A node as the view knows it: where it is, and what it is. What it does comes from the live values. */
export type Place = Pick<Spot, 'id' | 'x' | 'y' | 'z' | 'floor' | 'generator' | 'constant'> & {
  /** The audio destination: it is what is selected first. */
  destination?: boolean
  /** The type of the node, to tell what is like the one before. */
  type?: string
}

interface Options {
  /** The pose that shows everything now. */
  frame: () => Pose
  /** The nodes that can be filmed now: those on floors that are hidden are not among them. */
  spots: () => Place[]
  /** The width of the part of the picture that is seen, over its height. */
  aspect?: () => number
  random?: () => number
}

const KEYS = ['x', 'y', 'z', 'reach', 'tilt', 'yaw'] as const
/** A shot is left after this long, whether the camera has got there or not, in ms. */
const LONGEST = 12_000
/** The camera is nearly at a shot when it is this near to it, as a part of its distance. */
const NEAR = 0.2
/** The stiffness of the way back, per second: it settles in about `back`. */
const settle = () => 10_000 / AUTOPILOT.back

const nearestTo = (places: readonly Place[], s: Record<'x' | 'y' | 'z', Spring>) => {
  const d = (q: Place) => Math.hypot(q.x - s.x.value, q.y - s.y.value, q.z - s.z.value)
  let nearest: Place | undefined
  for (const p of places) if (!nearest || d(p) < d(nearest)) nearest = p
  return nearest
}

export class Autopilot {
  state: 'off' | 'filming' | 'returning' = 'off'
  readonly #frame: () => Pose
  readonly #spots: () => Place[]
  readonly #random: () => number
  readonly #aspect: () => number
  readonly #activity = new ActivityReader()
  readonly #springs = Object.fromEntries(KEYS.map((k) => [k, { value: 0, speed: 0 }])) as Record<
    (typeof KEYS)[number],
    Spring
  >
  /** What each spring follows: it goes to the aim, and the spring goes to it. */
  readonly #carrots = Object.fromEntries(KEYS.map((k) => [k, { value: 0, speed: 0 }])) as Record<
    (typeof KEYS)[number],
    Spring
  >
  #kept: Pose = { x: 0, y: 0, z: 0, reach: 1, tilt: 0, yaw: 0 }
  #shot?: Shot
  #last?: ShotKind
  /** In ms: since the shot began. */
  #age = 0
  /** The path of a flyover, in two paths: where and how. */
  #where: { x: number; y: number; z: number }[] = []
  #how: { x: number; y: number; z: number }[] = []
  #watching?: string
  /** In ms: since the watched node was chosen. */
  #watchedFor = 0
  /** The watched node is the first of the start: it is kept for `AUTOPILOT.firstHold`. */
  #first = false

  constructor({ frame, spots, aspect, random }: Options) {
    this.#frame = frame
    this.#spots = spots
    this.#aspect = aspect ?? (() => 4 / 3)
    this.#random = random ?? seeded(AUTOPILOT.seed)
  }

  /** The shot that is being filmed, for tests. */
  get shot() {
    return this.#shot
  }

  /** The node that the camera is on: it holds for `AUTOPILOT.selectHold` before the next. */
  get watching() {
    return this.#watching
  }

  /** Starts from `from`, which is where it goes back to. Starting on the way back goes on filming. */
  start(from: Pose) {
    if (this.state === 'filming') return
    if (this.state === 'off') {
      this.#kept = { ...from }
      for (const k of KEYS) {
        this.#springs[k] = { value: from[k], speed: 0 }
        this.#carrots[k] = { value: from[k], speed: 0 }
      }
      this.#activity.update({}, 0)
    }
    this.#shot = undefined
    this.#watching = undefined
    this.#first = false
    this.state = 'filming'
  }

  /** Goes back to where it started from. */
  stop() {
    if (this.state === 'filming') this.state = 'returning'
  }

  /** Ends it on the spot. Says where the camera was before, which is not where it is now, or nothing if it was off. */
  halt(): Pose | undefined {
    if (this.state === 'off') return
    this.state = 'off'
    this.#watching = undefined
    return { ...this.#kept }
  }

  /** The pose for the next frame, `ms` on, or nothing when it is off. */
  tick(ms: number, live: Record<string, NodeLive>): Pose | undefined {
    if (this.state === 'off') return
    this.#activity.update(live, ms)
    if (this.state === 'returning') return this.#back(ms)
    const places = this.#spots()
    if (this.#over(places)) this.#next(places)
    const shot = this.#shot!
    this.#age += ms
    this.#watch(places, ms)
    const target = this.#reined(this.#aim(shot))
    for (const k of KEYS) {
      const to = k === 'yaw' ? turnTo(this.#springs.yaw.value, target.yaw) : target[k]
      this.#follow(k, to, AUTOPILOT.omega[k === 'x' || k === 'y' || k === 'z' ? 'move' : k], ms)
    }
    return this.#pose()
  }

  /**
   * Of the nodes of the shot, the one that is nearest to the camera, the more active the nearer it counts.
   * It is kept for `AUTOPILOT.selectHold`, unless it is gone. An overview has none, and keeps the last.
   */
  #watch(places: readonly Place[], ms: number) {
    this.#watchedFor += ms
    const shot = this.#shot!
    const ids = shot.route ?? shot.members ?? (shot.focus ? [shot.focus] : [])
    const s = this.#springs
    const current = places.find((p) => p.id === this.#watching)?.type
    let best: string | undefined
    let nearest = Infinity
    for (const p of places) {
      if (!ids.includes(p.id)) continue
      const { peak, change } = this.#activity.read(p.id)
      const seen = (1 + peak + change) * (p.constant ? AUTOPILOT.constant : 1)
      const like = p.type !== undefined && p.type === current ? AUTOPILOT.sameType : 1
      const d = (Math.hypot(p.x - s.x.value, p.y - s.y.value, p.z - s.z.value) / seen) * like
      if (d < nearest) [best, nearest] = [p.id, d]
    }
    if (!this.#watching) {
      // on the start there is always one: the destination, or else the node that is nearest
      const first = places.find((p) => p.destination) ?? nearestTo(places, s)
      if (first) [this.#watching, this.#watchedFor, this.#first] = [first.id, 0, true]
      return
    }
    const here = this.#watching !== undefined && places.some((p) => p.id === this.#watching)
    if (!best || best === this.#watching) return
    if (here && this.#watchedFor < (this.#first ? AUTOPILOT.firstHold : AUTOPILOT.selectHold))
      return
    this.#watching = best
    this.#watchedFor = 0
    this.#first = false
  }

  /** Whether the shot is done, or there is none, or what it looks at is gone. */
  #over(places: readonly Place[]) {
    const shot = this.#shot
    if (!shot) return true
    if (shot.focus && !places.some((p) => p.id === shot.focus)) return true
    if (shot.members?.some((id) => !places.some((p) => p.id === id))) return true
    if (this.#age >= LONGEST) return true
    // the next shot starts when this one has lasted its hold and the camera is nearly there: it is
    // still slowing down, and the next move takes over from its speed
    return this.#age >= shot.hold && this.#near(this.#pose(), shot.to)
  }

  #next(places: readonly Place[]) {
    const spots: Spot[] = places.map((p) => ({ ...p, ...this.#activity.read(p.id) }))
    const shot = pickShot(spots, this.#frame(), this.#last, this.#random, this.#aspect())
    this.#shot = shot
    this.#last = shot.kind
    this.#age = 0
    if (shot.path) {
      // the path is one curve for where, and another for how
      let yaw = this.#springs.yaw.value
      const how = shot.path.map((p) => ({ x: p.reach, y: p.tilt, z: (yaw = turnTo(yaw, p.yaw)) }))
      this.#where = shot.path.map(({ x, y, z }) => ({ x, y, z }))
      this.#how = how
    }
  }

  /** What the springs go to: the shot, or the point of its path that is on by now. */
  #aim({ to, path, hold }: Shot): Pose {
    if (!path) return to
    const u = ease('inOutCubic', this.#age / hold)
    const at = splineAt(this.#where, u)
    const how = splineAt(this.#how, u)
    return { x: at.x, y: at.y, z: at.z, reach: how.x, tilt: how.y, yaw: how.z }
  }

  /**
   * The aim, held at most `AUTOPILOT.lead` reaches and `AUTOPILOT.turn` degrees from where the camera is. The springs go
   * faster the farther the aim, so that a far shot would be flown at a speed that is too much.
   */
  #reined(aim: Pose): Pose {
    const s = this.#springs
    const limit = AUTOPILOT.lead * Math.max(CAMERA.minDistance, s.reach.value)
    const [dx, dy, dz] = [aim.x - s.x.value, aim.y - s.y.value, aim.z - s.z.value]
    const far = Math.hypot(dx, dy, dz)
    const f = far > limit ? limit / far : 1
    const dr = aim.reach - s.reach.value
    const turn = (key: 'tilt' | 'yaw', to: number) => {
      const d = (key === 'yaw' ? turnTo(s.yaw.value, to) : to) - s[key].value
      return s[key].value + Math.max(-AUTOPILOT.turn, Math.min(AUTOPILOT.turn, d))
    }
    return {
      ...aim,
      x: s.x.value + dx * f,
      y: s.y.value + dy * f,
      z: s.z.value + dz * f,
      reach: s.reach.value + Math.max(-limit, Math.min(limit, dr)),
      tilt: turn('tilt', aim.tilt),
      yaw: turn('yaw', aim.yaw),
    }
  }

  /** The carrot goes to `to`, and the spring to the carrot. */
  #follow(k: (typeof KEYS)[number], to: number, omega: number, ms: number) {
    stepSpring(this.#carrots[k], to, omega * AUTOPILOT.follow, ms)
    stepSpring(this.#springs[k], this.#carrots[k].value, omega, ms)
  }

  #pose(): Pose {
    const s = this.#springs
    return {
      x: s.x.value,
      y: s.y.value,
      z: s.z.value,
      reach: Math.max(CAMERA.minDistance, s.reach.value),
      tilt: Math.min(TILT.limit - 1, Math.max(0, s.tilt.value)),
      yaw: s.yaw.value,
    }
  }

  #near(pose: Pose, to: Pose) {
    const size = Math.max(to.reach, 1) * NEAR
    return (
      Math.hypot(pose.x - to.x, pose.y - to.y, pose.z - to.z) < size &&
      Math.abs(pose.reach - to.reach) < size
    )
  }

  #back(ms: number): Pose {
    const kept = this.#kept
    for (const k of KEYS) {
      const to = k === 'yaw' ? turnTo(this.#springs.yaw.value, kept.yaw) : kept[k]
      this.#follow(k, to, settle(), ms)
    }
    const home = KEYS.every((k) => {
      const s = this.#springs[k]
      const to = k === 'yaw' ? turnTo(s.value, kept.yaw) : kept[k]
      const [close, still] = k === 'tilt' || k === 'yaw' ? [0.05, 0.1] : [0.01, 0.05]
      return Math.abs(s.value - to) < close && Math.abs(s.speed) < still
    })
    if (home) {
      this.state = 'off'
      return { ...kept }
    }
    return this.#pose()
  }
}
