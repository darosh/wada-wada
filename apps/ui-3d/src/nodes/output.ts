// The output: its sign, and what it runs at.
import type { NodeLive, OutputInfo } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import { informs } from './info.ts'

function anchors({ sampleRate, baseLatency, outputLatency, channels, maxChannels }: OutputInfo) {
  const latency = outputLatency || baseLatency
  return [
    {
      param: 'rate',
      text: `${sampleRate / 1000} kHz`,
      x: -0.7,
      y: -0.4,
      slot: { side: 'left', level: -0.9 },
    },
    {
      param: 'buffer',
      text: `${Math.round(baseLatency * sampleRate)} samples`,
      x: -0.7,
      y: 0.4,
      slot: { side: 'left', level: 0.9 },
    },
    {
      param: 'latency',
      text: `${Math.round(latency * 1000)} ms`,
      x: 0.7,
      y: -0.4,
      slot: { side: 'right', level: -0.9 },
    },
    {
      param: 'channels',
      text: `${channels} of ${maxChannels} ch`,
      x: 0.7,
      y: 0.4,
      slot: { side: 'right', level: 0.9 },
    },
  ] as const
}

export const output = informs<OutputInfo>({
  read: ({ output: found }: NodeLive) => found,
  shapes: (_, { theme }) => iconOf('AudioDestinationNode', theme)!,
  anchors: (values) => [...anchors(values)],
})
