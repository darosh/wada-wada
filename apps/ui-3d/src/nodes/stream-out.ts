// A stream out: its sign, and what the stream is. Its facts only tell. Its level is the signal
// of the node, as for any other.
import type { NodeLive, StreamOutInfo } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'

function anchors({ sampleRate, channels, tracks, live }: StreamOutInfo) {
  return [
    {
      param: 'rate',
      text: `${sampleRate / 1000} kHz`,
      x: -0.7,
      y: -0.4,
      slot: { side: 'left', level: -0.9 },
    },
    {
      param: 'channels',
      text: `${channels} ch`,
      x: -0.7,
      y: 0.4,
      slot: { side: 'left', level: 0.9 },
    },
    {
      param: 'state',
      text: live ? 'live' : 'ended',
      x: 0.7,
      y: -0.4,
      slot: { side: 'right', level: -0.9 },
    },
    {
      param: 'tracks',
      text: `${tracks} ${tracks === 1 ? 'track' : 'tracks'}`,
      x: 0.7,
      y: 0.4,
      slot: { side: 'right', level: 0.9 },
    },
  ] as const
}

export const streamOut: NodeKind<StreamOutInfo> = {
  params: [],
  props: [],
  info: true,
  read: ({ streamOut: found }: NodeLive) => found,
  shapes: (_, { theme }) => iconOf('MediaStreamAudioDestinationNode', theme)!,
  anchors: (values) => [...anchors(values)],
  unused: () => ['rate', 'channels', 'state', 'tracks'],
  zoneAt: () => undefined,
  cursor: () => undefined,
  step: (_, from) => from,
  drag: (_, from) => from,
}
