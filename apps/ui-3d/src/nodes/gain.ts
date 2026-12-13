// The gain: a level, on a scale that fits it.
import type { NodeLive } from '@wada-wada/graph'
import { KNOB, PICTURE } from '../config.ts'
import { polygonData, rectData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'

interface Gain {
  gain: number
}

/** The top of the scale: 1, 2 or 5 times a power of ten, with some room above the value. */
export function scaleOf(value: number) {
  const least = Math.max(2, 1.25 * Math.abs(value))
  const power = 10 ** Math.floor(Math.log10(least))
  return power * [1, 2, 5, 10].find((m) => m * power >= least)!
}

function read({ params }: NodeLive): Gain | undefined {
  const { gain } = params
  if (gain) return { gain: rounded(gain.value) }
}

/** The height of the picture this much of the way up, from its bottom. */
const level = (x: number) => PICTURE.high * (2 * Math.min(1, x) - 1)

function shapes({ gain }: Gain, { palette, off, hover }: Look): Shape[] {
  const top = scaleOf(gain)
  const at = level(Math.abs(gain) / top)
  const color = off.has('gain') ? palette.offText : palette.text
  const { high, bar, pointer, level: thin } = PICTURE
  const tip = bar + pointer / 3
  return [
    {
      key: 'track',
      color: hover ? palette.off : palette.track,
      layer: 0,
      ...rectData(-bar, -high, 2 * bar, 2 * high),
    },
    {
      key: 'bar',
      color: palette[off.has('gain') ? 'off' : 'control'],
      layer: 1,
      ...rectData(-bar, -high, 2 * bar, at + high),
    },
    // where nothing changes
    {
      key: 'unity',
      color,
      layer: 2,
      ...rectData(-1.5 * bar, level(1 / top) - thin / 2, 3 * bar, thin),
    },
    {
      key: 'value',
      color,
      layer: 2,
      ...polygonData([
        [tip, at],
        [tip + pointer, at - pointer / 2],
        [tip + pointer, at + pointer / 2],
      ]),
    },
    // a minus below, which has no width for what is not negative
    {
      key: 'sign',
      color,
      layer: 0,
      ...rectData(gain < 0 ? -bar : 0, -high - 3 * thin, gain < 0 ? 2 * bar : 0, thin),
    },
  ]
}

function step(_param: string, from: Gain, pixels: number): Gain {
  if (!pixels) return from
  // on the side of zero that it is on
  const sign = from.gain < 0 ? -1 : 1
  const size = Math.abs(from.gain) + (sign * pixels * scaleOf(from.gain)) / KNOB.bar
  return { gain: rounded(sign * Math.max(0, size)) }
}

export const gain: NodeKind<Gain> = {
  step,
  params: ['gain'],
  props: [],
  read,
  shapes,
  anchors: ({ gain }) => [
    {
      param: 'gain',
      text: `gain ${gain}`,
      x: PICTURE.bar + (4 * PICTURE.pointer) / 3,
      y: -level(Math.abs(gain) / scaleOf(gain)),
      slot: { side: 'right', level: -0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? 'gain' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : 'upDown'),
  drag: (_zone, from, { y }, off) => (off.has('gain') ? from : step('gain', from, y)),
}
