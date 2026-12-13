// The delay: an hourglass, filled from the bottom as far as the delay is of its scale.
import type { NodeLive } from '@wada-wada/graph'
import { KNOB, PICTURE } from '../config.ts'
import { polygonData, rectData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'

interface Delay {
  delayTime: number
}

/** The top of the scale in seconds: 1, 2 or 5 times a power of ten, with room above the value. */
export function delayScale(value: number) {
  const least = Math.max(1, 1.25 * Math.abs(value))
  const power = 10 ** Math.floor(Math.log10(least))
  return power * [1, 2, 5, 10].find((m) => m * power >= least)!
}

function read({ params }: NodeLive): Delay | undefined {
  const { delayTime } = params
  if (delayTime) return { delayTime: rounded(delayTime.value) }
}

const text = (seconds: number) =>
  seconds < 1 ? `delay ${rounded(seconds * 1000)} ms` : `delay ${seconds} s`

/** The height in the glass this much of the way up the scale, from its bottom. */
const level = (x: number) => PICTURE.high * (2 * Math.min(1, Math.max(0, x)) - 1)

function shapes({ delayTime }: Delay, { palette, off, hover }: Look): Shape[] {
  const top = delayScale(delayTime)
  const part = Math.min(1, Math.max(0, delayTime / top))
  const { high, bar, pointer, level: thin } = PICTURE
  // the width of the glass at a height, 0 at its neck
  const wide = high * 0.8
  const color = off.has('delayTime') ? palette.offText : palette.text
  const across = (y: number) => (wide * Math.abs(y)) / high
  const sand = palette[off.has('delayTime') ? 'off' : 'control']
  // from the bottom of the glass up to `filled`, in the lower half and then in the upper
  const filled = level(part)
  const lower = Math.min(0, filled)
  const tip = wide + pointer / 3
  const at = level(part)
  const shapes: Shape[] = [
    {
      key: 'top',
      color: hover ? palette.off : palette.track,
      layer: 0,
      ...polygonData([
        [wide, high],
        [-wide, high],
        [0, 0],
      ]),
    },
    {
      key: 'bottom',
      color: hover ? palette.off : palette.track,
      layer: 0,
      ...polygonData([
        [-wide, -high],
        [wide, -high],
        [0, 0],
      ]),
    },
    {
      key: 'sand low',
      color: sand,
      layer: 1,
      ...polygonData([
        [-wide, -high],
        [wide, -high],
        [across(lower), lower],
        [-across(lower), lower],
      ]),
    },
  ]
  shapes.push(
    // where the delay is one second
    {
      key: 'unity',
      color,
      layer: 2,
      ...rectData(-wide - bar / 2, level(1 / top) - thin / 2, 2 * wide + bar, thin),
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
  )
  // a thin piece has no width: a sliver, not a missing shape
  shapes.push({
    key: 'sand high',
    color: sand,
    layer: 1,
    ...(filled > 0
      ? polygonData([
          [-across(0.001), 0],
          [across(0.001), 0],
          [across(filled), filled],
          [-across(filled), filled],
        ])
      : rectData(0, 0, 0, 0)),
  })
  return shapes
}

function step(_param: string, from: Delay, pixels: number): Delay {
  if (!pixels) return from
  const size = from.delayTime + (pixels * delayScale(from.delayTime)) / KNOB.bar
  return { delayTime: rounded(Math.max(0, size)) }
}

export const delay: NodeKind<Delay> = {
  step,
  params: ['delayTime'],
  props: [],
  read,
  shapes,
  anchors: ({ delayTime }) => [
    {
      param: 'delayTime',
      text: text(delayTime),
      x: PICTURE.high * 0.8 + (4 * PICTURE.pointer) / 3,
      y: -level(Math.min(1, delayTime / delayScale(delayTime))),
      slot: { side: 'right', level: -0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? 'delayTime' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : 'upDown'),
  drag: (_zone, from, { y }, off) => (off.has('delayTime') ? from : step('delayTime', from, y)),
}
