// A stream out: its sign, what the stream is, its channels to set, and a record of it to a file. The
// level is the signal of the node, as for any other.
import type { NodeLive, StreamOutInfo } from '@wada-wada/graph'
import { KNOB } from '../config.ts'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'

/** What the stream says, and the count of channels as the property of the node that the code sets. */
type Out = StreamOutInfo & { channelCount: number }

/** Channels that a drag reaches. */
const CHANNELS = { min: 1, max: 32 }

function anchors({ sampleRate, channelCount, tracks, live, recording }: Out) {
  return [
    {
      param: 'rate',
      text: `${sampleRate / 1000} kHz`,
      x: -0.7,
      y: -0.4,
      slot: { side: 'left', level: -0.9 },
    },
    {
      param: 'channelCount',
      text: `${channelCount} ch`,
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
    {
      // the file is made when it stops
      param: 'record',
      text: recording ? 'recording' : 'record',
      x: 0,
      y: 0.75,
      slot: { side: 'right', level: 0 },
    },
  ] as const
}

/** The sign takes a press as the button that starts and stops the record. */
const onSign = ({ x, y }: { x: number; y: number }) => Math.abs(x) <= 0.45 && Math.abs(y) <= 0.45

export const streamOut: NodeKind<Out> = {
  params: [],
  // the channels are written to the code; the record is of the run, and is no part of it
  props: ['channelCount'],
  live: ['recording'],
  read: ({ streamOut: found }: NodeLive) => found && { ...found, channelCount: found.channels },
  shapes: (_, { theme }) => iconOf('MediaStreamAudioDestinationNode', theme)!,
  anchors: (values) => [...anchors(values)],
  unused: () => ['rate', 'state', 'tracks'],
  zoneAt: (at) => (onSign(at) ? 'button' : undefined),
  cursor: (zone) => (zone === 'button' ? 'play' : zone === 'record' ? 'turn' : undefined),
  step: (param, from, pixels) =>
    param === 'channelCount'
      ? {
          ...from,
          channelCount: Math.min(
            CHANNELS.max,
            Math.max(CHANNELS.min, from.channelCount + Math.trunc(pixels / KNOB.perType)),
          ),
        }
      : from,
  drag: (_, from) => from,
  click: (zone, from) =>
    zone === 'record' || zone === 'button' ? { ...from, recording: !from.recording } : undefined,
}
