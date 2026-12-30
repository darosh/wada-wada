// The shots of the autopilot: where the camera goes next, chosen by chance from what the nodes do.
import { pickWeighted } from './autopilot-math.ts'
import { dollyFor, lensFor } from './camera-math.ts'
import { AUTOPILOT, CAMERA, GRID } from './config.ts'

export type ShotKind = 'detail' | 'generator' | 'cluster' | 'flyover' | 'overview'

/** Where the camera is: what it looks at, the height of the floor it is on, its distance (as `reach` in view.ts), tilt and yaw. */
export interface Pose {
  x: number
  y: number
  z: number
  reach: number
  tilt: number
  yaw: number
}

/** A node as the autopilot sees it. `z` is the height of its floor. The numbers are those of `Activity`. */
export interface Spot {
  id: string
  x: number
  y: number
  z: number
  floor: number
  /** It has no inputs: it makes sound, it does not take it. */
  generator: boolean
  /** A constant source: it does nothing to see, and is shot less. */
  constant: boolean
  peak: number
  change: number
  low: number
  high: number
}

export interface Shot {
  kind: ShotKind
  /** How long it lasts, in ms. */
  hold: number
  to: Pose
  /** A flyover: the poses to pass, the last of which is `to`. */
  path?: Pose[]
  /** A flyover: the nodes of its path, in order. */
  route?: string[]
  /** The node that is looked at, which ends the shot when it is gone. */
  focus?: string
  /** The nodes that a cluster is of. */
  members?: string[]
}

type Info = keyof typeof AUTOPILOT.info
const INFO = ['peak', 'low', 'high', 'change'] as const satisfies readonly Info[]
const slope = Math.tan((CAMERA.fov * Math.PI) / 360)
/** World units around what a cluster is framed on. */
const PAD = 1.5

const activity = (s: Spot) => s.peak + s.change
/** How much a spot is wanted: a constant source, which is dull to look at, is wanted `AUTOPILOT.constant` as much. */
const wanted = (s: Spot, value: number) => value * (s.constant ? AUTOPILOT.constant : 1)

/**
 * The least reach for a camera that looks at the floor at the height `z` from this tilt, with
 * floors at the heights `floors` that have nodes. `AUTOPILOT.minCells` cells fit the height of the
 * screen there; and on a floor above `z` as well, which is nearer the camera, and so bigger.
 */
export function floorReach(z: number, tilt: number, floors: readonly number[]) {
  const flat = (AUTOPILOT.minCells * GRID.cell * Math.sqrt(3)) / (2 * slope)
  const lens = lensFor(tilt, {
    flat: CAMERA.topFov,
    full: CAMERA.fov,
    until: CAMERA.fovUntil,
    curve: CAMERA.fovCurve,
  })
  // how far the camera is above `z` for one unit of reach
  const rise = Math.max(0.1, dollyFor(lens, CAMERA.fov) * Math.cos((tilt * Math.PI) / 180))
  const above = Math.max(0, ...floors.map((f) => f - z))
  return flat + above / rise
}

/**
 * The next shot. `frame` is the pose that shows everything. Spots on floors that are hidden
 * must be left out by the caller. `last` is the kind that was shot before, which is made less
 * likely. There is always a shot: the overview, when nothing else can be done.
 */
export function pickShot(
  spots: readonly Spot[],
  frame: Pose,
  last: ShotKind | undefined,
  random: () => number,
  aspect = 4 / 3,
): Shot {
  const between = ([a, b]: readonly [number, number]) => a + (b - a) * random()
  const most = (key: Info) => Math.max(0, ...spots.map((s) => s[key]))
  const active = spots.filter((s) => activity(s) >= AUTOPILOT.quiet)
  const calm = active.length === 0
  const generators = spots.filter((s) => s.generator && s.peak >= AUTOPILOT.loud)
  const possible: Record<ShotKind, boolean> = {
    detail: INFO.some((k) => most(k) > 0),
    generator: generators.length > 0,
    cluster: active.length >= 2,
    flyover: spots.length >= 3,
    overview: true,
  }
  const kinds = Object.keys(AUTOPILOT.moves) as ShotKind[]
  const kind =
    pickWeighted(
      kinds,
      (k) =>
        possible[k]
          ? (calm ? AUTOPILOT.silent[k] : AUTOPILOT.moves[k].weight) *
            (k === last ? AUTOPILOT.again : 1)
          : 0,
      random,
    ) ?? 'overview'
  const move = AUTOPILOT.moves[kind]
  const hold = between(move.hold)
  const floors = [...new Set(spots.map((s) => s.z))]
  const looking = (at: { x: number; y: number; z: number }, reach: number, yaw?: number): Pose => {
    const tilt = between(move.tilt)
    return {
      x: at.x,
      y: at.y,
      z: at.z,
      reach: Math.max(CAMERA.minDistance, reach, floorReach(at.z, tilt, floors)),
      tilt,
      yaw: yaw ?? frame.yaw + between(move.yaw),
    }
  }

  if (kind === 'detail') {
    const info = pickWeighted(INFO, (k) => AUTOPILOT.info[k] * most(k), random) ?? 'peak'
    const one = pickWeighted(spots, (s) => wanted(s, s[info]), random)!
    return { kind, hold, to: looking(one, frame.reach * between(move.reach)), focus: one.id }
  }
  if (kind === 'generator') {
    const one = pickWeighted(generators, (s) => wanted(s, s.peak), random)!
    return { kind, hold, to: looking(one, frame.reach * between(move.reach)), focus: one.id }
  }
  if (kind === 'cluster') {
    const ranked = active.toSorted((a, b) => wanted(b, activity(b)) - wanted(a, activity(a)))
    // on the floor of the most active: one camera does not look at two
    const here = ranked.filter((s) => s.floor === ranked[0]!.floor)
    const members = here.slice(0, Math.max(2, Math.min(here.length, 3 + Math.floor(random() * 3))))
    const [x0, x1] = [Math.min(...members.map((s) => s.x)), Math.max(...members.map((s) => s.x))]
    const [y0, y1] = [Math.min(...members.map((s) => s.y)), Math.max(...members.map((s) => s.y))]
    const fit = Math.max(((y1 - y0) / 2 + PAD) / slope, ((x1 - x0) / 2 + PAD) / (slope * aspect))
    const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: ranked[0]!.z }
    return {
      kind,
      hold,
      to: looking(middle, fit * between(move.reach)),
      members: members.map((s) => s.id),
    }
  }
  if (kind === 'flyover') {
    const ranked = spots.toSorted((a, b) => wanted(b, activity(b)) - wanted(a, activity(a)))
    const count = Math.min(ranked.length, 3 + Math.floor(random() * 3))
    // from the most active on to the nearest of the rest
    const left = ranked.slice(0, count)
    const route = [left.shift()!]
    while (left.length) {
      const from = route.at(-1)!
      left.sort(
        (a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y),
      )
      route.push(left.shift()!)
    }
    if (random() < 0.5) route.reverse()
    let yaw = frame.yaw
    const path = route.map((s, i) => {
      const next = route[i + 1]
      const [hx, hy] = next ? [next.x - s.x, next.y - s.y] : [0, 0]
      // the camera looks the way it travels
      if (Math.hypot(hx, hy) > 1e-6) yaw = (Math.atan2(-hx, hy) * 180) / Math.PI
      return looking(s, frame.reach * between(move.reach), yaw + between(move.yaw) / 4)
    })
    return {
      kind,
      hold,
      to: path.at(-1)!,
      path,
      focus: route.at(-1)!.id,
      route: route.map((s) => s.id),
    }
  }
  return { kind: 'overview', hold, to: looking(frame, frame.reach * between(move.reach)) }
}
