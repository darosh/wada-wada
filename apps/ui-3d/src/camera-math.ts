// Where the pointer is on the floor, and what moving or zooming the camera does to it. Pure
// maths on the camera of `aimCamera` in view.ts: it looks at a target from `reach` away,
// tilted from straight above (0) towards along the floor (90), turned about the vertical.
import { TILT } from './config.ts'
import { ease, type EaseName } from './ease.ts'

/** The camera: the point it looks at, its distance, tilt, yaw and field of view (degrees). */
export interface Rig {
  x: number
  y: number
  z: number
  reach: number
  tilt: number
  yaw: number
  fov: number
}

/** A point of the screen, from -1 to 1, y up. */
export interface Ndc {
  x: number
  y: number
}

/** A pointer over the floor further than this many reaches from the target is above the horizon, as good as. */
export const HORIZON = 4

type V = [number, number, number]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** The point of the plane through the target, parallel to the floors, under a point of the screen. */
export function groundHit(
  rig: Rig,
  ndc: Ndc,
  aspect: number,
): { x: number; y: number } | undefined {
  const t = (rig.tilt * Math.PI) / 180
  const y = (rig.yaw * Math.PI) / 180
  const [st, ct, sy, cy] = [Math.sin(t), Math.cos(t), Math.sin(y), Math.cos(y)]
  const forward: V = [-st * sy, st * cy, -ct]
  const up: V = [-ct * sy, ct * cy, st]
  const right = cross(forward, up)
  const slope = Math.tan((rig.fov * Math.PI) / 360)
  const dir = forward.map(
    (f, i) => f + ndc.x * slope * aspect * right[i]! + ndc.y * slope * up[i]!,
  ) as V
  // the camera is `reach` from the target, back along the forward vector
  const height = rig.reach * ct
  if (dir[2] >= 0) return undefined
  const s = height / -dir[2]
  const hit = {
    x: rig.x - rig.reach * forward[0] + s * dir[0],
    y: rig.y - rig.reach * forward[1] + s * dir[1],
  }
  return Math.hypot(hit.x - rig.x, hit.y - rig.y) > HORIZON * rig.reach ? undefined : hit
}

/** What to add to the target so that the floor under `from` is under `to`. */
export function grabShift(rig: Rig, from: Ndc, to: Ndc, aspect: number) {
  const a = groundHit(rig, from, aspect)
  const b = groundHit(rig, to, aspect)
  return a && b ? { x: a.x - b.x, y: a.y - b.y } : undefined
}

/** The target and reach after `factor` times closer, with the floor under `ndc` staying there. */
export function zoomAt(
  rig: Rig,
  ndc: Ndc,
  factor: number,
  aspect: number,
  { min, max }: { min: number; max: number },
) {
  const reach = Math.min(max, Math.max(min, rig.reach / factor))
  const point = groundHit(rig, ndc, aspect)
  const next = point && groundHit({ ...rig, reach }, ndc, aspect)
  return {
    x: next && point ? rig.x + point.x - next.x : rig.x,
    y: next && point ? rig.y + point.y - next.y : rig.y,
    reach,
  }
}

/**
 * The field of view for a tilt: the flat one from above, the full one from `until` degrees on, and
 * between along `curve` (a line by default). A curve that is level at its ends has no corner where it
 * meets the full lens, and does not leave the flat one all at once.
 */
export const lensFor = (
  tilt: number,
  {
    flat,
    full,
    until,
    curve = 'linear',
  }: { flat: number; full: number; until: number; curve?: EaseName },
) => flat + (full - flat) * ease(curve, tilt / until)

const slopeOf = (fov: number) => Math.tan((fov * Math.PI) / 360)

/** How many times further away a lens of `fov` is than the `reference` one, for what is at the target to be as big. */
export const dollyFor = (fov: number, reference: number) => slopeOf(reference) / slopeOf(fov)

/**
 * Where the camera must look for `point` to be `px` pixels to the right of the middle of the screen
 * (to the left for a negative number), in a screen `height` pixels high and a field of view of
 * `fov`, `reach` away: what is over a part of the screen centres the picture on the rest.
 */
export function lookedAtFor(
  point: { x: number; y: number },
  yaw: number,
  reach: number,
  px: number,
  height: number,
  fov: number,
) {
  const perPixel = (2 * reach * Math.tan((fov * Math.PI) / 360)) / height
  const turned = (yaw * Math.PI) / 180
  return {
    x: point.x - px * perPixel * Math.cos(turned),
    y: point.y - px * perPixel * Math.sin(turned),
  }
}

/** The tilt of the panel after this one, towards along the floor (1) or from above (-1); the ends stay. */
export function nextTilt(now: number, by: 1 | -1): number {
  const { steps } = TILT
  let near = 0
  for (const [i, step] of steps.entries())
    if (Math.abs(step - now) < Math.abs(steps[near]! - now)) near = i
  return steps[Math.min(steps.length - 1, Math.max(0, near + by))]!
}
