// Parts that pictures are made of. All of it is in discs: the middle of a node is 0,0
// and its rim 1 away, y up. Places and angles of the pointer are as on screen, y down.
import { ARCS, KNOB, PICTURE, SEGMENTS } from '../config.ts'
import { discData, lineData, quadData, type Mesh, type Point } from '../solid.ts'
import type { Palette } from '../theme.ts'

export interface Shape extends Mesh {
  /** The same for the same part from one picture to the next. */
  key: string
  color: string
  /** What is on what: 0 at the back. */
  layer: number
  /** For a wave that drifts: the `uv` of each vertex, as `drift-bit.ts` reads them. */
  uvs?: Float32Array
  drift?: boolean
}

export type Arc = (typeof ARCS)['lower']

/**
 * A line with exactly `count` points, the spare ones repeating the last. A picture then keeps its
 * mesh from one draw to the next, and only moves it, however many points the line needed.
 */
export const spare = (points: Point[], count: number): Point[] =>
  points.length >= count
    ? points
    : [...points, ...Array.from({ length: count - points.length }, () => points.at(-1)!)]

/** Coarse enough that a value which barely moves is not drawn again. */
/** Half a second of lit, half a second of dim: what blinks for a change that is on its way (a start that is waited for, a stop). */
export const blinking = (now = performance.now()) => Math.floor(now / 350) % 2 === 0

export const rounded = (value: number) => Number(value.toPrecision(3))

/** From one end of the arc of a detune to the middle, in cents. */
export const DETUNE = 1200

/** A detune after a drag across, in pixels. */
export const turnDetune = (from: number, x: number) =>
  rounded(Math.min(DETUNE, Math.max(-DETUNE, from + x / KNOB.perCent)))

export const hz = (value: number) =>
  Math.abs(value) < 1000 ? `${rounded(value)} Hz` : `${rounded(value / 1000)} kHz`

/** Points of an arc between two angles, in degrees as on screen: 90 is down. */
const arcPoints = (radius: number, from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i): Point => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [radius * Math.cos(angle), -radius * Math.sin(angle)]
  })

/** The place on an arc this far along it, 0 to 1, y down. */
export const onArc = ({ radius, from, to }: Arc, x: number) => {
  const angle = ((from + (to - from) * x) * Math.PI) / 180
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }
}

/** Whether a place of the disc takes an arc. */
export function onZone({ x, y }: { x: number; y: number }, { radius, from, to }: Arc) {
  const angle = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
  return (
    Math.abs(Math.hypot(x, y) - radius) <= KNOB.reach &&
    angle >= Math.min(from, to) - KNOB.margin &&
    angle <= Math.max(from, to) + KNOB.margin
  )
}

/** A control: its track, and how far along it the value is. */
export function control(
  name: string,
  { radius, from, to }: Arc,
  value: number,
  color: string,
  palette: Palette,
  /** Under the pointer, with the colour of its track then. */
  lit?: string,
): Shape[] {
  // always as many points, so that only they move when the value does
  const steps = Math.ceil(Math.abs(to - from) / SEGMENTS.arc)
  const at = from + (to - from) * value
  const end = arcPoints(radius, at, at, 1)[0]!
  return [
    {
      // the rest of it, so that the value is not drawn over it
      key: `${name} track`,
      color: lit ?? palette.track,
      layer: 0,
      ...lineData(arcPoints(radius, at, to, steps), PICTURE.track),
    },
    {
      key: `${name} value`,
      color: lit ? palette.text : color,
      layer: 1,
      ...lineData(arcPoints(radius, from, at, steps), PICTURE.track),
    },
    {
      key: `${name} end`,
      color: lit ? palette.text : color,
      layer: 2,
      ...discData(...end, PICTURE.end, SEGMENTS.marker),
    },
  ]
}

/** One mark for each type on the arc of types, the one in use stands out. */
export function typeMarks(
  types: readonly string[],
  type: string,
  palette: Palette,
  off: boolean,
  /** The colour of the others, when under the pointer. */
  lit?: string,
  /** The arc the marks are on. */
  arc: Arc = ARCS.type,
): Shape[] {
  const { radius, from, to } = arc
  const step = (to - from) / types.length
  return types.map((name, i) => {
    const chosen = name === type
    const color = chosen ? (off ? palette.offText : palette.text) : (lit ?? palette.track)
    // one rectangle along the arc, as long as the room it has
    const middle = ((from + (i + 0.5) * step) * Math.PI) / 180
    const room = (Math.abs(step) - 2) * (Math.PI / 180)
    return {
      key: `type ${i}`,
      color,
      layer: 0,
      ...quadData(
        radius * Math.cos(middle),
        -radius * Math.sin(middle),
        2 * radius * Math.sin(room / 2),
        chosen ? PICTURE.mark : PICTURE.otherMark,
        Math.atan2(-Math.cos(middle), -Math.sin(middle)),
      ),
    }
  })
}
