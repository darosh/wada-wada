// The output: its sign, and what it runs at.
import type { NodeLive, OutputInfo } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'

/** What the device reads while the page lets the user choose one. */
export const CHOOSING = '…'

function anchors({
  sampleRate,
  baseLatency,
  outputLatency,
  channels,
  maxChannels,
  device,
}: OutputInfo) {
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
    {
      param: 'device',
      text: device || 'default device',
      x: 0,
      y: 0.75,
      slot: { side: 'right', level: 0 },
    },
  ] as const
}

const READ_ONLY = ['rate', 'buffer', 'latency', 'channels']

/**
 * Its facts only tell, except the device: a click on the lower part of it, or on the
 * name of the device, asks the page to let the user choose one.
 */
export const output: NodeKind<OutputInfo> = {
  params: [],
  props: ['device'],
  read: ({ output: found }: NodeLive) => found,
  shapes: (_, { theme }) => iconOf('AudioDestinationNode', theme)!,
  anchors: (values) => [...anchors(values)],
  unused: () => READ_ONLY,
  zoneAt: ({ x, y }) => (y > 0.55 && Math.abs(x) < 0.5 ? 'device' : undefined),
  cursor: (zone, off) => (zone === 'device' && !off.has(zone) ? 'select' : undefined),
  step: (_, from) => from,
  drag: (_, from) => from,
  click: (zone, from) =>
    zone === 'device' && from.sinkable ? { ...from, device: CHOOSING } : undefined,
}
