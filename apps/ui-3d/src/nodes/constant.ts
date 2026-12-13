// The constant source: the line of its offset, on axes that start at the left edge.
import type { NodeLive } from '@wada-wada/graph'
import { ICON, KNOB, PICTURE } from '../config.ts'
import { polygonData, rectData, ribbonData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'
import { scaleOf } from './gain.ts'

interface Constant {
  offset: number
}

function read({ params }: NodeLive): Constant | undefined {
  const { offset } = params
  if (offset) return { offset: rounded(offset.value) }
}

/** The height of an offset on the picture, from the line of zero. */
const heightOf = (offset: number) =>
  PICTURE.high * Math.max(-1, Math.min(1, offset / scaleOf(offset)))

function shapes({ offset }: Constant, { palette, off, hover }: Look): Shape[] {
  const { high: half, pointer, level: thin } = PICTURE
  const at = heightOf(offset)
  const color = off.has('offset') ? palette.offText : palette.text
  const axis = hover ? palette.off : palette.track
  const tip = half + pointer / 3
  return [
    // zero, and the axis of the values at the left edge
    { key: 'axis x', color: axis, layer: 0, ...rectData(-half, -thin / 2, 2 * half, thin) },
    { key: 'axis y', color: axis, layer: 0, ...rectData(-half, -half, thin, 2 * half) },
    {
      key: 'line',
      color,
      layer: 1,
      ...ribbonData(
        [
          [-half, at],
          [0, at],
          [half, at],
        ],
        ICON.stroke / 2,
      ),
    },
    // at the end of the line, pointing at it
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
  ]
}

function step(_param: string, from: Constant, pixels: number): Constant {
  if (!pixels) return from
  // the whole height is twice the scale
  const size = (2 * pixels * scaleOf(from.offset)) / KNOB.bar
  return { offset: rounded(from.offset + size) }
}

export const constant: NodeKind<Constant> = {
  step,
  params: ['offset'],
  props: [],
  read,
  shapes,
  anchors: ({ offset }) => [
    {
      param: 'offset',
      text: `offset ${offset}`,
      x: PICTURE.high + (4 * PICTURE.pointer) / 3,
      y: -heightOf(offset),
      slot: { side: 'right', level: -0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? 'offset' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : 'upDown'),
  drag: (_zone, from, { y }, off) => (off.has('offset') ? from : step('offset', from, y)),
}
