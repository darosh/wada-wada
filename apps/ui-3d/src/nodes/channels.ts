// A split or a merge: the fan of its channels, whose number is written in the code.
import { KNOB } from '../config.ts'
import { iconOf } from './icons.ts'
import type { Anchor, NodeKind } from './kind.ts'

/** What the Web Audio API allows, and how many a pixel of a drag is. */
export const CHANNELS = { least: 1, most: 32, fallback: 6, perPixel: 1 / 14 }

const within = (n: number) => Math.min(CHANNELS.most, Math.max(CHANNELS.least, Math.round(n)))

/** A kind of node whose `prop` is its number of channels: outlets of a split, inlets of a merge. */
function channels(type: string, prop: string, side: 'left' | 'right'): NodeKind {
  const step = (_: string, from: Record<string, number>, pixels: number) => ({
    [prop]: within(from[prop]! + pixels * CHANNELS.perPixel),
  })
  const way = side === 'left' ? -1 : 1
  return {
    params: [],
    props: [prop],
    // the count is in the graph, not in what runs
    read: () => undefined,
    shapes: (values, { theme }) => iconOf(type, theme, 0, values[prop])!,
    anchors: (values): Anchor[] => [
      {
        param: prop,
        text: `${values[prop]} ${side === 'left' ? 'in' : 'out'}`,
        x: way * 0.45,
        y: 0,
        // above the dot, so that the leader line has its angle
        slot: { side, level: -0.9 },
      },
    ],
    zoneAt: ({ x, y }) => (Math.hypot(x, y) <= KNOB.picture ? prop : undefined),
    cursor: (zone, off) => (off.has(zone) ? undefined : 'upDown'),
    step,
    drag: (zone, from, { y }, off) => (off.has(zone) ? from : step(zone, from, y)),
  }
}

export const splitter = channels('ChannelSplitterNode', 'numberOfOutputs', 'right')
export const merger = channels('ChannelMergerNode', 'numberOfInputs', 'left')
