// A slider: a value on a track across two cells, dragged left and right. A Parameter
// slider controls a parameter of a node, a Variable slider a `const` of the code.
import { GRID, KEYS, KNOB, NODE, PICTURE } from '../config.ts'
import { centerOf } from '../footprint.ts'
import { polygonData, rectData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import { rounded, type Shape } from './shape.ts'

export interface Slider {
  /** Missing while nothing tells it, such as a Parameter slider without a target. */
  value?: number
  min: number
  max: number
  step: number
  /** What a Parameter slider controls. */
  to?: string
  param?: string
  /** The `const` of a Variable slider. */
  variable?: string
}

/** From the middle of a slider to its end, in discs: as of any node two cells wide. */
const REACH = (centerOf({ q: 0, r: 0 }, 2).x + NODE.radius) / NODE.radius
/** How high the track is, in discs, y up: in the middle. */
const TRACK = 0
/** Where the number is shown, above the track and its pointer. */
export const NUMBER = 0.55
/** How far above and below the middle the face takes a drag, in discs. */
const FACE = Math.min(0.8, GRID.cell / 2 / NODE.radius)

/** The nearest step of the range, from its lower end. */
export function snap(value: number, { min, max, step }: Pick<Slider, 'min' | 'max' | 'step'>) {
  const on = min + Math.round((value - min) / step) * step
  return Number(Math.max(min, Math.min(max, on)).toPrecision(10))
}

const shown = (value: number) => Number(value.toPrecision(5))

const nameOf = ({ variable, to, param }: Slider) =>
  variable ?? (to === undefined ? undefined : `${to} ${param}`)

/** The value after a drag across by this many pixels: the bar of a gain is the whole range. */
const moved = (from: Slider, value: number, pixels: number): Slider => {
  const next = snap(value + (pixels / KNOB.bar) * (from.max - from.min), from)
  return next === from.value ? from : { ...from, value: next }
}

function step(param: string, from: Slider, pixels: number): Slider {
  if (!pixels) return from
  if (param === 'value') return from.value === undefined ? from : moved(from, from.value, pixels)
  if (param !== 'min' && param !== 'max') return from
  const end = rounded(from[param] + (pixels / KNOB.bar) * (from.max - from.min))
  const next = { ...from, [param]: end }
  // the step goes with the range, unless it was said
  return next.min < next.max ? next : from
}

function shapes(values: Slider, { palette, off, hover, reach = REACH }: Look): Shape[] {
  const { value, min, max } = values
  const half = reach - KEYS.inset * 1.333
  const { pointer } = PICTURE
  let { bar } = PICTURE
  bar /= 2
  const track: Shape = {
    key: 'track',
    color: hover ? palette.off : palette.track,
    layer: 0,
    ...rectData(-half, TRACK - bar, 2 * half, 2 * bar),
  }
  if (value === undefined) return [track]
  const at = -half + 2 * half * Math.max(0, Math.min(1, (value - min) / (max - min)))
  // the pointer is below the track, its tip up
  const tip = TRACK - bar - pointer / 3
  return [
    track,
    {
      key: 'bar',
      color: palette[off.has('value') ? 'off' : 'control'],
      layer: 1,
      ...rectData(-half, TRACK - bar, at + half, 2 * bar),
    },
    {
      key: 'value',
      color: off.has('value') ? palette.offText : palette.text,
      layer: 2,
      ...polygonData([
        [at, tip],
        [at - pointer / 2, tip - pointer],
        [at + pointer / 2, tip - pointer],
      ]),
    },
  ]
}

export const slider: NodeKind<Slider> = {
  params: ['value', 'min', 'max'],
  props: [],
  // it has no live values of its own: the scene takes them from the graph
  read: () => undefined,
  // only the number, of one size: the name is in the legend of a selected node
  say: ({ value }) => (value === undefined ? undefined : String(rounded(value))),
  shapes,
  // the ends of the range touch the ends of the track from outside, the slant of the line taking up the distance to the column
  anchors: (values, half = 0) => {
    const { value, min, max } = values
    const name = nameOf(values) ?? 'value'
    const end = half + 1 - KEYS.inset
    const { bar, pointer } = PICTURE
    const frac = value === undefined ? 0.5 : Math.max(0, Math.min(1, (value - min) / (max - min)))
    return [
      {
        // the dot is on the pointer
        param: 'value',
        text: value === undefined ? name : `${name} ${shown(value)}`,
        x: -end + 2 * end * frac,
        y: -TRACK + bar + pointer / 3 + pointer / 2,
        slot: { side: 'right', level: 0.9 },
        flat: true,
      },
      {
        param: 'min',
        text: `min ${shown(min)}`,
        x: -end,
        y: -TRACK,
        slot: { side: 'left', level: -0.9 },
        flat: true,
      },
      {
        param: 'max',
        text: `max ${shown(max)}`,
        x: end,
        y: -TRACK,
        slot: { side: 'right', level: -0.9 },
        flat: true,
      },
    ]
  },
  zoneAt: ({ x, y }) =>
    Math.abs(x) <= REACH - KEYS.inset / 2 && Math.abs(y) <= FACE ? 'value' : undefined,
  cursor: (zone, off) => (off.has(zone) ? undefined : 'across'),
  step,
  drag: (_zone, from, { x }, off) =>
    off.has('value') || from.value === undefined || !x ? from : moved(from, from.value, x),
}
