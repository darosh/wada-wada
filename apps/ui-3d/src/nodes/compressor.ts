// The compressor: the level that comes out for each that goes in, with the time that it takes round it.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS, ICON, KNOB, PICTURE, SEGMENTS } from '../config.ts'
import { polygonData, rectData, ribbonData, type Point } from '../solid.ts'
import type { Anchor, Look, NodeKind } from './kind.ts'
import { control, onArc, onZone, rounded, type Shape } from './shape.ts'

interface Compressor {
  /** In dB. */
  threshold: number
  knee: number
  ratio: number
  /** In seconds. */
  attack: number
  release: number
}

/** The levels that the picture spans, in dB, and the ratios and times that can be set. */
const FLOOR = -100
const RATIOS = [1, 20] as const
const TIMES = [0.001, 1] as const
/** The widest knee, in dB, at the end of its arc. */
const KNEES = [0, 40] as const
const kneeX = (db: number) => clamp(db / KNEES[1], [0, 1])
const SQUARES = 6

const clamp = (value: number, [low, high]: readonly [number, number]) =>
  Math.min(high, Math.max(low, value))

function read({ params }: NodeLive): Compressor | undefined {
  const { threshold, knee, ratio, attack, release } = params
  if (!threshold || !knee || !ratio || !attack || !release) return
  return {
    threshold: rounded(threshold.value),
    knee: rounded(knee.value),
    ratio: rounded(ratio.value),
    attack: rounded(attack.value),
    release: rounded(release.value),
  }
}

/** The level that comes out, for one that goes in, both in dB. */
export function outputOf({ threshold, knee, ratio }: Compressor, input: number) {
  const over = input - threshold
  if (2 * over < -knee) return input
  if (2 * over >= knee) return threshold + over / ratio
  // inside the knee, where the slope turns from 1 to that of the ratio
  return input + ((1 / ratio - 1) * (over + knee / 2) ** 2) / (2 * knee)
}

/** Where a level is on the picture, from its middle, along one side. */
const along = (db: number) => PICTURE.high * ((2 * Math.min(0, Math.max(FLOOR, db))) / -FLOOR + 1)

const place = (values: Compressor, input: number): Point => [
  along(input),
  along(outputOf(values, input)),
]

/** Points of the curve, from the lowest level to 0 dB. */
function curve(values: Compressor) {
  const count = SEGMENTS.compressor
  return Array.from({ length: count + 1 }, (_, i) => place(values, FLOOR + (-FLOOR * i) / count))
}

/** Where on a scale from 0 to 1 a time is, on a scale of tenths. */
const timeX = (seconds: number) =>
  Math.min(1, Math.max(0, Math.log10(seconds / TIMES[0]) / Math.log10(TIMES[1] / TIMES[0])))
const timeAt = (x: number) =>
  rounded(TIMES[0] * (TIMES[1] / TIMES[0]) ** Math.min(1, Math.max(0, x)))

const text = (seconds: number) =>
  seconds < 1 ? `${rounded(seconds * 1000)} ms` : `${rounded(seconds)} s`

function shapes(values: Compressor, { palette, off, hover, chosen }: Look): Shape[] {
  const half = PICTURE.high
  const thin = PICTURE.level
  const line = curve(values)
  const area = [[half, -half] as Point, ...line.toReversed()]
  const color = off.has('threshold') && off.has('ratio') ? palette.offText : palette.text
  const lit = (zone: string) => (hover === zone ? palette.off : undefined)
  const arc = (name: string) => palette[off.has(name) ? 'off' : 'control']
  const grid = lit('picture') ?? palette.track
  const lines = Array.from({ length: SQUARES + 1 }, (_, i): [string, number] => [
    String(i),
    (2 * i * half) / SQUARES - half,
  ])
  return [
    // what is below the curve
    {
      key: 'area',
      color: palette[off.has('threshold') && off.has('ratio') ? 'off' : 'control'],
      layer: 0,
      ...polygonData(area),
    },
    ...lines.flatMap(([key, at]): Shape[] => [
      {
        key: `column ${key}`,
        color: grid,
        layer: 1,
        ...rectData(at - thin / 2, -half, thin, 2 * half),
      },
      {
        key: `row ${key}`,
        color: grid,
        layer: 1,
        ...rectData(-half, at - thin / 2, 2 * half, thin),
      },
    ]),
    { key: 'curve', color, layer: 2, ...ribbonData(line, ICON.stroke / 2) },
    ...control('attack', ARCS.upper, timeX(values.attack), arc('attack'), palette, lit('attack')),
    ...control(
      'release',
      ARCS.lower,
      timeX(values.release),
      arc('release'),
      palette,
      lit('release'),
    ),
    // outside the disc, and only on a selected node, as the detune of an oscillator
    ...(chosen
      ? control('knee', ARCS.detune, kneeX(values.knee), arc('knee'), palette, lit('knee'))
      : []),
  ]
}

function anchors(values: Compressor): Anchor[] {
  const [cornerX, cornerY] = place(values, values.threshold)
  const [endX, endY] = place(values, 0)
  return [
    {
      param: 'attack',
      text: `attack ${text(values.attack)}`,
      ...onArc(ARCS.upper, timeX(values.attack)),
      slot: { side: 'left', level: -1.4 },
    },
    {
      param: 'release',
      text: `release ${text(values.release)}`,
      ...onArc(ARCS.lower, timeX(values.release)),
      slot: { side: 'left', level: 1.3 },
    },
    {
      param: 'threshold',
      text: `threshold ${values.threshold} dB`,
      x: cornerX,
      y: -cornerY,
      slot: { side: 'right', level: -1.4 },
    },
    {
      param: 'knee',
      text: `knee ${values.knee} dB`,
      ...onArc(ARCS.detune, kneeX(values.knee)),
      slot: { side: 'right', level: -1.9 },
    },
    {
      param: 'ratio',
      text: `ratio ${values.ratio}`,
      x: endX,
      y: -endY,
      slot: { side: 'right', level: 1.4 },
    },
  ]
}

function zoneAt(at: { x: number; y: number }, chosen: boolean) {
  if (Math.hypot(at.x, at.y) <= KNOB.picture) return 'picture'
  if (chosen && onZone(at, ARCS.detune)) return 'knee'
  if (onZone(at, ARCS.lower)) return 'release'
  if (onZone(at, ARCS.upper)) return 'attack'
}

function step(param: string, from: Compressor, pixels: number): Compressor {
  if (!pixels) return from
  if (param === 'threshold')
    return {
      ...from,
      threshold: rounded(clamp(from.threshold + pixels / KNOB.perThreshold, [FLOOR, 0])),
    }
  if (param === 'ratio') {
    // by the octave, so that the steps between low ratios are as big as those between high
    const x = Math.log(from.ratio) / Math.log(RATIOS[1]) + pixels / KNOB.across
    return { ...from, ratio: rounded(clamp(RATIOS[1] ** x, RATIOS)) }
  }
  if (param === 'knee')
    return {
      ...from,
      knee: rounded(clamp(from.knee + (pixels * KNEES[1]) / KNOB.across, KNEES)),
    }
  // a time grows to the right on both arcs
  const x = timeX(from[param as 'attack' | 'release']) + pixels / KNOB.across
  return { ...from, [param]: timeAt(x) }
}

function drag(
  zone: string,
  from: Compressor,
  { x, y }: { x: number; y: number },
  off: ReadonlySet<string>,
) {
  const moved: [string, number][] =
    zone === 'picture'
      ? [
          ['threshold', y],
          ['ratio', x],
        ]
      : [[zone, x]]
  let values = from
  for (const [param, pixels] of moved) if (!off.has(param)) values = step(param, values, pixels)
  return values
}

export const compressor: NodeKind<Compressor> = {
  params: ['threshold', 'knee', 'ratio', 'attack', 'release'],
  props: [],
  read,
  shapes,
  anchors,
  zoneAt,
  cursor(zone, off) {
    if (zone !== 'picture') return off.has(zone) ? undefined : 'across'
    const [x, y] = [!off.has('ratio'), !off.has('threshold')]
    return x && y ? 'both' : x ? 'across' : y ? 'upDown' : undefined
  },
  step,
  drag,
}
