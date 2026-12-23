// The biquad filter: what it does to each frequency, with its controls around it.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS, KNOB, PICTURE, SEGMENTS } from '../config.ts'
import { discData, lineData, rectData, type Point } from '../solid.ts'
import {
  centerX,
  frequencyAt,
  GAINING,
  qAt,
  qX,
  RANGE,
  responseAt,
  samples,
  TYPES,
  xOf,
  type FilterValues,
} from './filter-response.ts'
import type { Anchor, Look, NodeKind } from './kind.ts'
import {
  control,
  DETUNE,
  hz,
  onArc,
  onZone,
  rounded,
  spare,
  turnDetune,
  typeMarks,
  type Shape,
} from './shape.ts'

/** Where each value is named. */
const SLOTS = {
  type: { side: 'left', level: -1.4 },
  frequency: { side: 'left', level: 1.3 },
  detune: { side: 'right', level: -1.9 },
  gain: { side: 'right', level: -0.9 },
  Q: { side: 'right', level: 1.4 },
} as const

function read({ params, settings }: NodeLive): FilterValues | undefined {
  const { frequency, Q, gain, detune } = params
  const type = settings.type?.value
  if (!frequency || !Q || !gain || !detune || typeof type !== 'string') return
  return {
    type: type as BiquadFilterType,
    frequency: rounded(frequency.value),
    Q: rounded(Q.value),
    gain: rounded(gain.value),
    detune: rounded(detune.value),
  }
}

/** Where a place of the axis and a level are on the picture. */
export const place = (x: number, db: number): Point => [
  PICTURE.wide * (2 * x - 1),
  (PICTURE.high * db) / RANGE,
]

type Trace = { curve: Point[]; at: Point }
/** Each picture asks for its curve a few times in a frame, and most are the same as the last. */
const traced = new Map<string, Trace>()
const KEPT = 128

/** The curve on the picture, and where on it the filter works: what to take hold of. */
function trace(values: FilterValues): Trace {
  const key = `${values.type} ${values.frequency} ${values.Q} ${values.gain} ${values.detune}`
  const kept = traced.get(key)
  if (kept) return kept
  const found = samples(values, SEGMENTS.curve)
  const center = centerX(values)
  const { x, db } = found.find((s) => s.x === center)!
  const made = {
    curve: spare(
      found.map((s) => place(s.x, s.db)),
      SEGMENTS.curve,
    ),
    at: place(x, db),
  }
  if (traced.size >= KEPT) traced.clear()
  traced.set(key, made)
  return made
}

/** Where on the picture the gain shows: the flat part of a shelf, or the top of a peak. */
function gainAt(values: FilterValues): Point {
  if (values.type === 'peaking') return trace(values).at
  const x = values.type === 'lowshelf' ? PICTURE.shelf : 1 - PICTURE.shelf
  // else on the line of no change
  return place(x, GAINING.has(values.type) ? responseAt(values, [x])[0]! : 0)
}

const unused = ({ type }: FilterValues) => [
  ...(type === 'lowshelf' || type === 'highshelf' ? ['Q'] : []),
  ...(GAINING.has(type) ? [] : ['gain']),
]

/** A `chosen` one also has its type, on a ring of its own outside the disc. */
function shapes(values: FilterValues, { palette, off, chosen, hover }: Look): Shape[] {
  const { curve, at } = trace(values)
  const color = off.has('frequency') ? palette.offText : palette.text
  const arc = (name: string) => palette[off.has(name) ? 'off' : 'control']
  const lit = (zone: string) => (hover === zone ? palette.off : undefined)
  return [
    // no change of level
    {
      key: 'level',
      color: lit('picture') ?? palette.track,
      layer: 0,
      ...rectData(-PICTURE.wide, -PICTURE.level / 2, 2 * PICTURE.wide, PICTURE.level),
    },
    { key: 'curve', color, layer: 1, ...lineData(curve, PICTURE.curve) },
    { key: 'frequency', color, layer: 2, ...discData(...at, PICTURE.dot, SEGMENTS.marker) },
    ...(values.type === 'lowshelf' || values.type === 'highshelf'
      ? [
          {
            key: 'gain',
            color: off.has('gain') ? palette.offText : palette.text,
            layer: 2,
            ...discData(...gainAt(values), PICTURE.end, SEGMENTS.marker),
          },
        ]
      : []),
    ...control('Q', ARCS.lower, qX(values.Q), arc('Q'), palette, lit('Q')),
    ...control(
      'detune',
      ARCS.type,
      0.5 + values.detune / (2 * DETUNE),
      arc('detune'),
      palette,
      lit('detune'),
    ),
    ...(chosen
      ? typeMarks(TYPES, values.type, palette, off.has('type'), lit('type'), ARCS.detune)
      : []),
  ]
}

function anchors(values: FilterValues): Anchor[] {
  const [across, up] = trace(values).at
  const [gainX, gainY] = gainAt(values)
  return [
    { param: 'frequency', slot: SLOTS.frequency, text: hz(values.frequency), x: across, y: -up },
    { param: 'gain', slot: SLOTS.gain, text: `${values.gain} dB`, x: gainX, y: -gainY },
    {
      param: 'type',
      slot: SLOTS.type,
      text: values.type,
      ...onArc(ARCS.detune, (TYPES.indexOf(values.type) + 0.5) / TYPES.length),
    },
    { param: 'Q', slot: SLOTS.Q, text: `Q ${values.Q}`, ...onArc(ARCS.lower, qX(values.Q)) },
    {
      param: 'detune',
      slot: SLOTS.detune,
      text: `${values.detune} ct`,
      ...onArc(ARCS.type, 0.5 + values.detune / (2 * DETUNE)),
    },
  ]
}

function zoneAt(at: { x: number; y: number }, chosen: boolean) {
  if (Math.hypot(at.x, at.y) <= KNOB.picture) return 'picture'
  if (onZone(at, ARCS.lower)) return 'Q'
  if (onZone(at, ARCS.type)) return 'detune'
  if (chosen && onZone(at, ARCS.detune)) return 'type'
}

/** The type this many after another, around the end. */
const next = (type: BiquadFilterType, steps: number) =>
  TYPES[(((TYPES.indexOf(type) + steps) % TYPES.length) + TYPES.length) % TYPES.length]!

function step(param: string, from: FilterValues, pixels: number): FilterValues {
  if (param === 'type') return { ...from, type: next(from.type, Math.trunc(pixels / KNOB.perType)) }
  if (!pixels) return from
  if (param === 'detune') return { ...from, detune: turnDetune(from.detune, pixels) }
  if (param === 'Q') return { ...from, Q: rounded(qAt(qX(from.Q) + pixels / KNOB.across)) }
  if (param === 'gain')
    return { ...from, gain: rounded(Math.min(40, Math.max(-40, from.gain + pixels / KNOB.perDb))) }
  return { ...from, frequency: rounded(frequencyAt(xOf(from.frequency) + pixels / KNOB.across)) }
}

function drag(
  zone: string,
  from: FilterValues,
  { x, y }: { x: number; y: number },
  off: ReadonlySet<string>,
) {
  const moved: [string, number][] =
    zone === 'picture'
      ? [
          ['frequency', x],
          ['gain', y],
        ]
      : [[zone, x]]
  let values = from
  for (const [param, pixels] of moved)
    if (pixels && !off.has(param) && param !== 'type') values = step(param, values, pixels)
  return values
}

function click(zone: string, from: FilterValues, off: ReadonlySet<string>) {
  if (zone !== 'type') return
  if (off.has('type')) return from
  return { ...from, type: next(from.type, 1) }
}

export const filter: NodeKind<FilterValues> = {
  params: ['frequency', 'Q', 'gain', 'detune'],
  props: ['type'],
  read,
  shapes,
  anchors,
  unused,
  zoneAt,
  cursor(zone, off) {
    if (zone !== 'picture') return off.has(zone) ? undefined : zone === 'type' ? 'turn' : 'across'
    const [x, y] = [!off.has('frequency'), !off.has('gain')]
    return x && y ? 'both' : x ? 'across' : y ? 'upDown' : undefined
  },
  step,
  drag,
  click,
}
