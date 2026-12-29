// A media element taken into the graph: its sign, and how the element plays. Its facts only tell:
// the element is made by the code, and what it does is its own.
import type { MediaInfo, NodeLive } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'

/** Minutes and seconds. */
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function anchors({ state, position, duration, playbackRate, loop, name }: MediaInfo) {
  return [
    { param: 'state', text: state, x: -0.7, y: -0.4, slot: { side: 'left', level: -0.9 } },
    {
      param: 'position',
      text: duration ? `${clock(position)} / ${clock(duration)}` : clock(position),
      x: -0.7,
      y: 0.4,
      slot: { side: 'left', level: 0.9 },
    },
    {
      param: 'rate',
      text: `${Math.round(playbackRate * 100) / 100}×`,
      x: 0.7,
      y: -0.4,
      slot: { side: 'right', level: -0.9 },
    },
    {
      param: 'loop',
      text: loop ? 'loop' : 'once',
      x: 0.7,
      y: 0.4,
      slot: { side: 'right', level: 0.9 },
    },
    {
      param: 'source',
      text: name || 'no source',
      x: 0,
      y: 0.75,
      slot: { side: 'right', level: 0 },
    },
  ] as const
}

export const element: NodeKind<MediaInfo> = {
  params: [],
  props: [],
  moves: true,
  info: true,
  read: ({ media }: NodeLive) => media,
  shapes: (_, { theme }) => iconOf('MediaElementAudioSourceNode', theme)!,
  anchors: (values) => [...anchors(values)],
  unused: () => ['state', 'position', 'rate', 'loop', 'source'],
  zoneAt: () => undefined,
  cursor: () => undefined,
  step: (_, from) => from,
  drag: (_, from) => from,
}
