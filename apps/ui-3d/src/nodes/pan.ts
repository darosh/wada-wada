// The stereo panner: a bar on its side, filled from the middle to the side that it pans to.
import type { NodeLive } from '@wada-wada/graph'
import { KNOB, PICTURE } from '../config.ts'
import { polygonData, rectData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'

interface Pan {
  /** -1 for all of it on the left, 1 for the right. */
  pan: number
}

function read({ params }: NodeLive): Pan | undefined {
  const { pan } = params
  if (pan) return { pan: rounded(pan.value) }
}

const clamp = (pan: number) => Math.min(1, Math.max(-1, pan))

/** How far across the bar a pan is, from its middle. */
const across = (pan: number) => PICTURE.high * clamp(pan)

function shapes({ pan }: Pan, { palette, off, hover }: Look): Shape[] {
  const at = across(pan)
  // half as thick as the bar of a gain
  const half = PICTURE.bar / 2
  const { high, pointer, level: thin } = PICTURE
  const color = off.has('pan') ? palette.offText : palette.text
  const tip = half + pointer / 3
  return [
    {
      key: 'track',
      color: hover ? palette.off : palette.track,
      layer: 0,
      ...rectData(-high, -half, 2 * high, 2 * half),
    },
    {
      key: 'bar',
      color: palette[off.has('pan') ? 'off' : 'control'],
      layer: 1,
      // from the middle, to either side
      ...rectData(Math.min(0, at), -half, Math.abs(at), 2 * half),
    },
    // the middle, where it does not pan
    {
      key: 'middle',
      color,
      layer: 2,
      ...rectData(-thin / 2, -1.5 * half, thin, 3 * half),
    },
    // under the bar, pointing up at the value
    {
      key: 'value',
      color,
      layer: 2,
      ...polygonData([
        [at - pointer / 2, -tip - pointer],
        [at + pointer / 2, -tip - pointer],
        [at, -tip],
      ]),
    },
  ]
}

function step(_param: string, from: Pan, pixels: number): Pan {
  if (!pixels) return from
  return { pan: rounded(clamp(from.pan + (2 * pixels) / KNOB.across)) }
}

export const pan: NodeKind<Pan> = {
  step,
  params: ['pan'],
  props: [],
  read,
  shapes,
  anchors: ({ pan }) => [
    {
      param: 'pan',
      text: `pan ${pan}`,
      x: across(pan),
      y: PICTURE.bar / 2 + (4 * PICTURE.pointer) / 3,
      slot: { side: 'right', level: 0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? 'pan' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : 'across'),
  drag: (_zone, from, { x }, off) => (off.has('pan') ? from : step('pan', from, x)),
}
