// What a biquad filter does, over a fixed axis of frequencies.

import { SEGMENTS } from '../config.ts'

export interface FilterValues {
  type: BiquadFilterType
  frequency: number
  Q: number
  gain: number
  detune: number
}

const LOW = 20
const HIGH = 20_000
/** Beyond this the curve is cut off. */
export const RANGE = 24

/** The types of filter that use their gain. */
export const GAINING = new Set<BiquadFilterType>(['peaking', 'lowshelf', 'highshelf'])

export const TYPES: BiquadFilterType[] = [
  'lowpass',
  'highpass',
  'bandpass',
  'lowshelf',
  'highshelf',
  'peaking',
  'notch',
  'allpass',
]

/** The ranges of Q and detune on their arcs: Q is logarithmic. */
export const qX = (q: number) => within(Math.log10(within(q, 1e-4, 1e3) / 1e-4) / 7, 0, 1)
export const qAt = (x: number) => 1e-4 * 10 ** (7 * within(x, 0, 1))

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The frequency at a place of the axis, 0 to 1, logarithmic. */
export const frequencyAt = (x: number) => LOW * (HIGH / LOW) ** within(x, 0, 1)
export const xOf = (hz: number) =>
  within(Math.log(within(hz, LOW, HIGH) / LOW) / Math.log(HIGH / LOW), 0, 1)

type Limits = Record<'frequency' | 'Q' | 'gain' | 'detune', { min: number; max: number }>

/** Never played: filters are only made in it, to be asked what they would do. */
let context: OfflineAudioContext | undefined
/** What each value may be, read once. */
let limits: Limits | undefined

/**
 * The gain in dB at each of these places of the axis. Each time asks a filter that is
 * new: a filter that has its values set again and again keeps a list of what was set,
 * and every answer takes longer than the one before.
 */
export function responseAt(values: FilterValues, xs: readonly number[]): Float32Array {
  context ??= new OfflineAudioContext(1, 1, 48_000)
  if (!limits) {
    const fresh = new BiquadFilterNode(context)
    limits = {
      frequency: { min: fresh.frequency.minValue, max: fresh.frequency.maxValue },
      Q: { min: fresh.Q.minValue, max: fresh.Q.maxValue },
      gain: { min: fresh.gain.minValue, max: fresh.gain.maxValue },
      detune: { min: fresh.detune.minValue, max: fresh.detune.maxValue },
    }
  }
  const taken = (name: keyof Limits) =>
    Number.isFinite(values[name]) ? within(values[name], limits![name].min, limits![name].max) : 0
  const probe = new BiquadFilterNode(context, {
    type: values.type,
    frequency: taken('frequency'),
    Q: taken('Q'),
    gain: taken('gain'),
    detune: taken('detune'),
  })
  const frequencies = Float32Array.from(xs, frequencyAt)
  const magnitude = new Float32Array(xs.length)
  probe.getFrequencyResponse(frequencies, magnitude, new Float32Array(xs.length))
  return magnitude.map((m) => {
    const db = 20 * Math.log10(m)
    // right on a very narrow resonance it is Infinity, which is the top
    return Number.isNaN(db) ? -RANGE : within(db, -RANGE, RANGE)
  })
}

/** The gain in dB at `points` frequencies, evenly from one end of the axis to the other. */
export const response = (values: FilterValues, points: number) =>
  responseAt(
    values,
    Array.from({ length: points }, (_, i) => i / (points - 1)),
  )

/** Where on the axis the filter works: its frequency, moved by its detune. */
export const centerX = ({ frequency, detune }: FilterValues) =>
  xOf(frequency * 2 ** ((Number.isFinite(detune) ? detune : 0) / 1200))

export interface Sample {
  x: number
  db: number
}

/** A piece of the curve between two samples, with what is in the middle of it. */
interface Piece {
  from: Sample
  to: Sample
  middle: Sample
}

/** How much a piece asks for a sample: for how far it bends, and a little for its width. */
const need = ({ from, to, middle }: Piece) => {
  const width = to.x - from.x
  if (width <= SEGMENTS.curveFinest) return -1
  return Math.abs(middle.db - (from.db + to.db) / 2) + 2 * width
}

/**
 * The curve as `count` samples, close together where it bends, and one right at the
 * centre, so that a spike of any width is there.
 */
export function samples(values: FilterValues, count: number): Sample[] {
  const read = (xs: number[]) => {
    const db = responseAt(values, xs)
    return xs.map((x, i): Sample => ({ x, db: db[i]! }))
  }
  const pieces = (ends: [Sample, Sample][]) => {
    const middles = read(ends.map(([from, to]) => (from.x + to.x) / 2))
    return ends.map(([from, to], i): Piece => ({ from, to, middle: middles[i]! }))
  }
  const even = Array.from({ length: SEGMENTS.curveStart }, (_, i) => i / (SEGMENTS.curveStart - 1))
  const found = read([...new Set([...even, centerX(values)])].toSorted((a, b) => a - b))
  let open = pieces(found.slice(1).map((to, i) => [found[i]!, to]))
  while (found.length < count) {
    open = open.toSorted((a, b) => need(b) - need(a))
    const split = open.splice(0, Math.min(SEGMENTS.curveBatch, count - found.length))
    found.push(...split.map((p) => p.middle))
    open.push(
      ...pieces(
        split.flatMap(({ from, to, middle }): [Sample, Sample][] => [
          [from, middle],
          [middle, to],
        ]),
      ),
    )
  }
  return found.toSorted((a, b) => a.x - b.x)
}
