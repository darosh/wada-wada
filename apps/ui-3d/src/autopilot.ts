// The autopilot: films the patch by itself. It picks a shot (`shots.ts`) after a shot and moves the
// camera to each along a move (`move.ts`) that starts from the speed that the camera has and ends at
// rest, and a flyover along its path. It only works out a pose; the view puts the camera there.
import type { NodeLive } from '@wada-wada/graph'
import { ActivityReader } from './activity.ts'
import { seeded, splineAt, stepSpring, turnTo, type Spring } from './autopilot-math.ts'
import { AUTOPILOT, CAMERA, TILT } from './config.ts'
import { ease } from './ease.ts'
import { Move, moveMs, type Rates } from './move.ts'
import { floorReach, pickShot, type Pose, type Shot, type ShotKind, type Spot } from './shots.ts'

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
/** The stiffness of the way back, per second: it settles in about `back`. */
const settle = () => 10_000 / AUTOPILOT.back

/** How soft the least reach is held, as a share of the reach: the ramp where it takes hold is this long, and the camera may be this much nearer than the least while it takes hold. */
const SOFT = 0.04

const zero = (): Rates => ({ x: 0, y: 0, z: 0, reach: 0, tilt: 0, yaw: 0 })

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
  /** The move to the shot, or to the start of its path. */
  #move?: Move
  /** What the camera moves by, and what that changes by, in units a second: where the next move starts from. */
  #speed = zero()
  /** The move of the last frame, in units a second: the speed of half a frame before. */
  #rate = zero()
  #push = zero()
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
    // the first move takes over what the camera does now: nothing from rest, the way back from its speed
    for (const k of KEYS) {
      ;[this.#speed[k], this.#rate[k], this.#push[k]] = [
        this.#springs[k].speed,
        this.#springs[k].speed,
        0,
      ]
    }
    this.#shot = undefined
    this.#move = undefined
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
    const before = this.#raw()
    const aim = this.#aimAt(shot)
    this.#settle(before, aim, ms)
    return this.#pose([...new Set(places.map((p) => p.z))])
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
    // the next shot starts when this one has lasted its hold and its move is nearly done: the camera
    // is still slowing down, and the next move takes over from its speed
    return this.#age >= this.#span(shot)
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
    // from where the camera is, and as it moves now, to the shot, or to where its path begins
    const from = this.#raw()
    const to = shot.path ? this.#along(shot, 0) : shot.to
    // a shot that is held is flown for all of its hold: slowing down, never still before the next
    const ms = moveMs(from, to, shot.path ? 0 : shot.hold / AUTOPILOT.move.switch)
    this.#move = new Move(from, to, this.#speed, this.#push, ms)
  }

  /** How long the shot goes on, in ms: a flyover goes its path after the move to it, the rest holds. */
  #span(shot: Shot) {
    const move = this.#move!.ms
    return shot.path ? move + shot.hold : Math.max(shot.hold, move * AUTOPILOT.move.switch)
  }

  /** The pose of a flyover, `u` of the way along its path (0 to 1, eased: it starts and ends at rest). */
  #along(shot: Shot, age: number): Pose {
    const u = ease('inOutCubic', age / shot.hold)
    const at = splineAt(this.#where, u)
    const how = splineAt(this.#how, u)
    return { x: at.x, y: at.y, z: at.z, reach: how.x, tilt: how.y, yaw: how.z }
  }

  /** Where the shot has the camera now: along the move, and when it has come to a path, along that. */
  #aimAt(shot: Shot): Pose {
    const move = this.#move!
    return shot.path && this.#age >= move.ms
      ? this.#along(shot, this.#age - move.ms)
      : move.at(this.#age)
  }

  /** The pose as it is, with no limits of the tilt. */
  #raw(): Pose {
    const s = this.#springs
    return {
      x: s.x.value,
      y: s.y.value,
      z: s.z.value,
      reach: s.reach.value,
      tilt: s.tilt.value,
      yaw: s.yaw.value,
    }
  }

  /** The camera goes to `aim`: its speed, and what the speed changes by, are what the next move starts from. */
  #settle(before: Pose, aim: Pose, ms: number) {
    const t = ms / 1000
    for (const k of KEYS) {
      // what the frame moved by is the speed half a frame ago: the speed now is that, and the push on
      const rate = (aim[k] - before[k]) / t
      this.#push[k] = (rate - this.#rate[k]) / t
      this.#rate[k] = rate
      const speed = rate + (this.#push[k] * t) / 2
      this.#speed[k] = speed
      this.#springs[k] = { value: aim[k], speed }
      this.#carrots[k] = { value: aim[k], speed }
    }
  }

  /** The carrot goes to `to`, and the spring to the carrot. */
  #follow(k: (typeof KEYS)[number], to: number, omega: number, ms: number) {
    stepSpring(this.#carrots[k], to, omega * AUTOPILOT.follow, ms)
    stepSpring(this.#springs[k], this.#carrots[k].value, omega, ms)
  }

  /**
   * The pose the camera takes. With the `floors` that have nodes, it never comes closer than
   * `AUTOPILOT.minCells` allow: a move that starts with speed overshoots the reach of its shot.
   * Above the limit the pose is the spring, so that there is no jump on the start or the way back;
   * below it the limit is taken up by a ramp of the logarithm, with no corner where it takes hold.
   */
  #pose(floors: readonly number[] = []): Pose {
    const s = this.#springs
    const tilt = Math.min(TILT.limit - 1, Math.max(0, s.tilt.value))
    const z = s.z.value
    let reach = Math.max(CAMERA.minDistance, s.reach.value)
    if (floors.length) {
      // a camera that starts nearer than that (a small graph is framed close) is not pushed out
      const least = Math.min(floorReach(z, tilt, floors), this.#kept.reach)
      // nothing is added while the reach is above the least: the pose is the spring, as on the way back.
      // Below it the pose is held up by a ramp that begins gently, so that there is no corner either.
      const short = Math.log(least) - Math.log(reach)
      if (short > 0)
        reach *= Math.exp(short < SOFT ? (short * short) / (2 * SOFT) : short - SOFT / 2)
    }
    return { x: s.x.value, y: s.y.value, z, reach, tilt, yaw: s.yaw.value }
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
