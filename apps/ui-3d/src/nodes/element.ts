// A media element taken into the graph: its sign, and how the element plays. The element is made by
// the code, and what it does is its own: a click on the sign plays or pauses it, the arc below
// scrubs it, and its rate and loop are set here. None of that is written to the code: it goes to the
// element while the code runs.
import type { MediaInfo, NodeLive } from '@wada-wada/graph'
import { ARCS } from '../config.ts'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'
import { control, onArc, onZone } from './shape.ts'

/** Rates that the arc above reaches. */
export const RATE = { min: 0.25, max: 4 }
/** How far a drag across the arc of the position goes, in pixels: the whole of the element. */
const SCRUB = 200
/** Pixels that make a doubling of the rate. */
const DOUBLING = 100

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
/** Where a rate is on its arc, 0 to 1: even steps are doublings. */
const rateX = (rate: number) =>
  clamp(Math.log(rate / RATE.min) / Math.log(RATE.max / RATE.min), 0, 1)
const rounded = (rate: number) => clamp(Math.round(rate * 100) / 100, RATE.min, RATE.max)
const placed = (position: number, duration: number) =>
  duration ? clamp(position / duration, 0, 1) : 0

/** Minutes and seconds. */
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function anchors({ state, position, duration, playbackRate, loop, name }: MediaInfo) {
  return [
    { param: 'state', text: state, x: -0.7, y: -0.4, slot: { side: 'left', level: -0.9 } },
    {
      param: 'position',
      text: duration ? `${clock(position)} / ${clock(duration)}` : clock(position),
      ...onArc(ARCS.lower, placed(position, duration)),
      slot: { side: 'left', level: 1.3 },
    },
    {
      param: 'rate',
      text: `${Math.round(playbackRate * 100) / 100}×`,
      ...onArc(ARCS.upper, rateX(playbackRate)),
      slot: { side: 'right', level: -1.4 },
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

/** The sign takes a press as the button that plays and pauses. */
const onSign = ({ x, y }: { x: number; y: number }) => Math.abs(x) <= 0.45 && Math.abs(y) <= 0.45

export const element: NodeKind<MediaInfo> = {
  params: [],
  props: [],
  // what the element does is set on the element, and not written to the code
  live: ['state', 'position', 'playbackRate', 'loop'],
  moves: true,
  read: ({ media }: NodeLive) => media,
  shapes: ({ position, duration, playbackRate }, { theme, palette, off, hover }) => [
    ...iconOf('MediaElementAudioSourceNode', theme)!,
    ...control(
      'position',
      ARCS.lower,
      placed(position, duration),
      palette[off.has('position') ? 'off' : 'control'],
      palette,
      hover === 'position' ? palette.off : undefined,
    ),
    ...control(
      'rate',
      ARCS.upper,
      rateX(playbackRate),
      palette.control,
      palette,
      hover === 'rate' ? palette.off : undefined,
    ),
  ],
  anchors: (values) => [...anchors(values)],
  // a stream has no end to scrub to; the source only tells
  unused: ({ duration }) => ['source', ...(duration ? [] : ['position'])],
  zoneAt: (at, _chosen) =>
    onSign(at)
      ? 'button'
      : onZone(at, ARCS.lower)
        ? 'position'
        : onZone(at, ARCS.upper)
          ? 'rate'
          : undefined,
  cursor: (zone, off) =>
    zone === 'button'
      ? 'play'
      : zone === 'state' || zone === 'loop'
        ? 'turn'
        : (zone === 'position' || zone === 'rate') && !off.has(zone)
          ? 'across'
          : undefined,
  step: (param, from, pixels) =>
    param === 'rate'
      ? { ...from, playbackRate: rounded(from.playbackRate * 2 ** (pixels / DOUBLING)) }
      : param === 'position' && from.duration
        ? {
            ...from,
            position: clamp(from.position + (pixels / SCRUB) * from.duration, 0, from.duration),
          }
        : from,
  drag: (zone, from, by, off) =>
    off.has(zone)
      ? from
      : element.step(zone, from, zone === 'position' || zone === 'rate' ? by.x : 0),
  click: (zone, from) =>
    zone === 'loop'
      ? { ...from, loop: !from.loop }
      : zone === 'state' || zone === 'button'
        ? { ...from, state: from.state === 'playing' ? 'paused' : 'playing' }
        : undefined,
}
