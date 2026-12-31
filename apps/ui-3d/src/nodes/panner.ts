// A spatial panner: a map from above, with the listener in the middle and the source as a dot.
import type { NodeLive } from '@wada-wada/graph'
import { KNOB, MAP, PICTURE } from '../config.ts'
import { discData, polygonData, rectData, lineData, type Point } from '../solid.ts'
import type { Anchor, Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'

interface Panner {
  positionX: number
  positionY: number
  positionZ: number
  /** The distance at which the sound starts to fade. */
  refDistance: number
  /** How fast it fades beyond that: 0 is not at all. */
  rolloffFactor: number
}

const clamp = (units: number) => Math.min(MAP.reach, Math.max(-MAP.reach, units))

/** Discs from the middle of the map to a place on it. */
const along = (units: number) => (PICTURE.high * clamp(units)) / MAP.reach

function read({ params, settings }: NodeLive): Panner | undefined {
  const { positionX, positionY, positionZ } = params
  if (!positionX || !positionY || !positionZ) return
  const { refDistance, rolloffFactor } = settings
  return {
    positionX: rounded(positionX.value),
    positionY: rounded(positionY.value),
    positionZ: rounded(positionZ.value),
    refDistance: rounded(Number(refDistance?.value ?? 1)),
    rolloffFactor: rounded(Number(rolloffFactor?.value ?? 1)),
  }
}

/** Where the source is on the map, y up: in front of the listener, at negative z, is up. */
const placed = ({ positionX, positionZ }: Panner): Point => [along(positionX), -along(positionZ)]

function shapes(values: Panner, { palette, off, hover }: Look): Shape[] {
  const { high, level: thin, dot } = PICTURE
  const [x, y] = placed(values)
  const locked = off.has('positionX') && off.has('positionZ')
  const ring = Math.min(high, (high * Math.max(values.refDistance, 0)) / MAP.reach)
  const circle = Array.from({ length: MAP.ring + 1 }, (_, i): Point => {
    const angle = (2 * Math.PI * i) / MAP.ring
    return [ring * Math.cos(angle), ring * Math.sin(angle)]
  })
  return [
    {
      key: 'track',
      color: hover ? palette.off : palette.track,
      layer: 0,
      ...rectData(-high, -high, 2 * high, 2 * high),
    },
    // the middle, as the lines of a map
    {
      key: 'across',
      color: palette.control,
      layer: 1,
      ...rectData(-high, -thin / 2, 2 * high, thin),
    },
    {
      key: 'down',
      color: palette.control,
      layer: 1,
      ...rectData(-thin / 2, -high, thin, 2 * high),
    },
    { key: 'ring', color: palette.off, layer: 2, ...lineData(circle, thin) },
    // the listener, facing up
    {
      key: 'listener',
      color: palette.text,
      layer: 3,
      ...polygonData([
        [-MAP.ear * 2, -MAP.ear * 2],
        [MAP.ear * 2, -MAP.ear * 2],
        [0, MAP.ear * 2],
      ]),
    },
    {
      key: 'source',
      color: palette[locked ? 'off' : 'text'],
      layer: 4,
      ...discData(x, y, dot, 16),
    },
  ]
}

const units = (pixels: number) => (pixels * 2 * MAP.reach) / KNOB.across

/** The reference distances that can be set, and the most of the rolloff. */
const REFS = [0.1, 100] as const
const ROLLOFF = 10

function step(param: string, from: Panner, pixels: number): Panner {
  if (!pixels) return from
  if (param === 'positionX' || param === 'positionY' || param === 'positionZ')
    return { ...from, [param]: rounded(clamp(from[param] + units(pixels))) }
  if (param === 'refDistance') {
    // by the octave, as the ratio of a compressor
    const x =
      Math.log(from.refDistance / REFS[0]) / Math.log(REFS[1] / REFS[0]) + pixels / KNOB.across
    const ref = REFS[0] * (REFS[1] / REFS[0]) ** Math.min(1, Math.max(0, x))
    return { ...from, refDistance: rounded(ref) }
  }
  if (param === 'rolloffFactor')
    return {
      ...from,
      rolloffFactor: rounded(
        Math.min(ROLLOFF, Math.max(0, from.rolloffFactor + (pixels * ROLLOFF) / KNOB.across)),
      ),
    }
  return from
}

function drag(
  _zone: string,
  from: Panner,
  { x, y }: { x: number; y: number },
  off: ReadonlySet<string>,
): Panner {
  let values = from
  if (!off.has('positionX')) values = step('positionX', values, x)
  // up is in front of the listener, and that is towards negative z
  if (!off.has('positionZ')) values = step('positionZ', values, -y)
  return values
}

function anchors(values: Panner): Anchor[] {
  const [x, y] = placed(values)
  const { high } = PICTURE
  const dot = { x, y: -y }
  return [
    {
      param: 'positionX',
      text: `x ${values.positionX}`,
      ...dot,
      slot: { side: 'right', level: -0.9 },
    },
    // the height is not on the map: its legend is beside the middle
    {
      param: 'positionY',
      text: `y ${values.positionY}`,
      x: high,
      y: 0,
      slot: { side: 'right', level: 0 },
    },
    {
      param: 'positionZ',
      text: `z ${values.positionZ}`,
      ...dot,
      slot: { side: 'right', level: 0.9 },
    },
    {
      param: 'refDistance',
      text: `ref ${values.refDistance}`,
      x: -high,
      y: -high / 3,
      slot: { side: 'left', level: -0.5 },
    },
    {
      param: 'rolloffFactor',
      text: `rolloff ${values.rolloffFactor}`,
      x: -high,
      y: high / 3,
      slot: { side: 'left', level: 0.5 },
    },
  ]
}

export const panner: NodeKind<Panner> = {
  params: ['positionX', 'positionY', 'positionZ'],
  props: ['refDistance', 'rolloffFactor'],
  read,
  shapes,
  step,
  anchors,
  zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? 'picture' : undefined),
  cursor(zone, off) {
    if (!zone) return
    const [x, z] = [!off.has('positionX'), !off.has('positionZ')]
    return x && z ? 'both' : x ? 'across' : z ? 'upDown' : undefined
  },
  drag,
}
