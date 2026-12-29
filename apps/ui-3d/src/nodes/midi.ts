// A MIDI input: notes from the devices of the computer, sent to the instruments it is
// connected to. Its values are the channel and the device. It is not in the code, and it
// has no live values: the scene takes them from the graph.
//
// Its picture is the 16 channels as squares round a half circle, with the arrow of the
// output, turned to point down. The upper half is for what comes in, the lower for what
// goes out, so a MIDI output can have the same picture the other way up.
import { ICON, PICTURE } from '../config.ts'
import { lineData, polygonData, type Point } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { CHOOSING } from './output.ts'
import type { Shape } from './shape.ts'

interface Midi {
  /** 1 to 16, or 0 for every channel. */
  channel: number
  /** The name of the device, or nothing for every device. */
  device: string
  /** The channels that a note came in on lately, which is only of the view. */
  active?: readonly number[]
}

export const CHANNELS = 16

/** Pixels of a drag for one channel. */
const PER_CHANNEL = 10

const clamp = (channel: number) => Math.max(0, Math.min(CHANNELS, Math.round(channel)))

/** The radius of the half circle, and the side of a square, in discs. */
const RADIUS = 0.62
const SIDE = 0.085
/** The angle between two channels, and the gap between two squares. */
const STEP = Math.PI / (CHANNELS - 1)
const GAP = 0.045
/** The length of the arrow. */
const TAIL = 0.5

/** The name of a channel: `all` for 0. */
export const channelName = (channel: number) => (channel ? `ch ${channel}` : 'all')

/** What is written for a device. */
export const deviceName = (device: string) => device || 'all devices'

/**
 * The squares and the arrow of a MIDI node, y up. `up` is for an input, with the half circle
 * above its line, and the other way up for an output. The arrow goes from top to bottom.
 */
export function halfShapes(
  up: boolean,
  channel: number,
  { theme, palette, off }: Pick<Look, 'theme' | 'palette' | 'off'>,
  active: readonly number[] = [],
): Shape[] {
  const sign = up ? 1 : -1
  const squares = Array.from({ length: CHANNELS }, (_, i): Shape => {
    const on = !channel || channel === i + 1
    const angle = Math.PI * (1 - i / (CHANNELS - 1))
    // a piece of the ring, its sides parallel to the line half way to the next channel,
    // so that the gap to the next one is the same on the inner and on the outer side
    const edge = (r: number, side: number): Point => {
      const phi = sign * (angle + side * (STEP / 2 - Math.asin(GAP / 2 / r)))
      return [r * Math.cos(phi), r * Math.sin(phi)]
    }
    const inner = RADIUS - SIDE / 2
    const outer = RADIUS + SIDE / 2
    const corners: Point[] = [edge(inner, -1), edge(outer, -1), edge(outer, 1), edge(inner, 1)]
    // mirrored for an output, which turns it round
    if (!up) corners.reverse()
    return {
      key: `channel ${i + 1}`,
      color: active.includes(i + 1)
        ? theme.marker
        : !on
          ? palette.track
          : off.has('channel')
            ? palette.offText
            : palette.text,
      layer: on ? 1 : 0,
      ...polygonData(corners),
    }
  })
  // the same arrow as the output's, turned down
  // in the half without squares: from the middle for an input, to the middle for an output
  const top = up ? 0 : TAIL
  const bottom = up ? -TAIL : 0
  const stroke = (key: string, points: [number, number][]): Shape => ({
    key,
    color: palette.text,
    layer: 1,
    ...lineData(points, ICON.stroke),
  })
  const head = bottom
  return [
    ...squares,
    stroke('arrow', [
      [0, top],
      [0, bottom],
    ]),
    stroke('head', [
      [-ICON.head, head + ICON.head],
      [0, head],
      [ICON.head, head + ICON.head],
    ]),
  ]
}

/** Half the width of what can be dragged, and where the device is, in discs. */
const WIDE = RADIUS + SIDE
const NAME = 0.55

/**
 * An input has its half circle above the middle and a device name below it, and an
 * output is the other way up. An input may hear every channel, an output sends on one.
 */
function half(up: boolean): NodeKind<Midi> {
  const least = up ? 0 : 1
  const kind: NodeKind<Midi> = {
    params: ['channel'],
    props: ['device'],
    read: () => undefined,
    shapes: ({ channel, active }, look) => halfShapes(up, channel, look, active),
    // the name of the device is no value to drag: a click on it chooses
    step: (param, from, pixels) =>
      param === 'channel'
        ? {
            ...from,
            channel: Math.max(least, clamp(from.channel + pixels / PER_CHANNEL)),
          }
        : from,
    anchors: ({ channel, device }) => [
      {
        param: 'channel',
        text: channelName(channel),
        x: WIDE + PICTURE.pointer,
        y: up ? -0.3 : 0.3,
        slot: { side: 'right', level: up ? -0.9 : 0.9 },
      },
      {
        param: 'device',
        text: deviceName(device),
        x: 0,
        y: up ? 0.75 : -0.75,
        slot: { side: 'right', level: 0 },
      },
    ],
    // y down: the device is on the side without squares, the rest is the channel
    zoneAt: ({ x, y }) => {
      if (Math.abs(x) > WIDE || Math.abs(y) > 0.7) return
      const name = up ? y > NAME : y < -NAME
      return name && Math.abs(x) < 0.5 ? 'device' : 'channel'
    },
    cursor: (zone, off) => (off.has(zone) ? undefined : zone === 'device' ? 'select' : 'upDown'),
    drag: (zone, from, { y }, off) =>
      zone !== 'channel' || off.has('channel') ? from : kind.step('channel', from, y),
    click: (zone, from) => (zone === 'device' ? { ...from, device: CHOOSING } : undefined),
  }
  return kind
}

export const midi = half(true)
export const midiOut = half(false)
