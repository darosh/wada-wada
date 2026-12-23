// What a biquad filter does, over a fixed axis of frequencies.
//
// It is worked out here and not asked of a `BiquadFilterNode` (`getFrequencyResponse`): the picture
// is drawn again at every change of a value, and a node made for each of those on a context that
// does not render (an `OfflineAudioContext` never started) is never freed by Chrome, about 37 KB
// each, which made the tab grow to GBs while playing. Make no `AudioNode` per frame or per draw
// anywhere in the page; `filter-response.test.ts` checks this against a real node, once.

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

/** What each value may be: the limits of the parameters of a biquad filter at 48 kHz. */
const LIMITS = {
  frequency: { min: 0, max: 24_000 },
  Q: { min: -3.4028235e38, max: 3.4028235e38 },
  gain: { min: -3.4028235e38, max: 1541.273 },
  detune: { min: -153_600, max: 153_600 },
}
const NYQUIST = 24_000

/** A filter that only multiplies. */
const gain = (g: number): Poly => ({ b: [g, 0, 0], a: [1, 0, 0] })

interface Poly {
  b: number[]
  a: number[]
}
/** What a filter has to work out its coefficients: `f` from 0 to 1 of the way to the Nyquist frequency. */
interface Terms {
  f: number
  Q: number
  A: number
  cos: number
  sin: number
}

const PASS: Poly = { b: [1, 0, 0], a: [1, 0, 0] }
const BLOCK: Poly = { b: [0, 0, 0], a: [1, 0, 0] }
const inside = ({ f }: Terms) => f > 0 && f < 1

/** The filters of a Q in dB: with their end of the axis, where they are a gain and no more. */
const resonant =
  (low: boolean) =>
  (t: Terms): Poly => {
    if (!inside(t)) return gain(low ? t.f : 1 - t.f)
    const alpha = t.sin / (2 * 10 ** (t.Q / 20))
    const beta = (1 + (low ? -t.cos : t.cos)) / 2
    return { b: [beta, low ? 2 * beta : -2 * beta, beta], a: [1 + alpha, -2 * t.cos, 1 - alpha] }
  }

/** A filter of a Q that is a width, with what it is outside of the axis and at no width. */
const narrow =
  (outside: Poly, none: Poly, make: (alpha: number, t: Terms) => Poly) =>
  (t: Terms): Poly => {
    if (!inside(t)) return outside
    return t.Q > 0 ? make(t.sin / (2 * t.Q), t) : none
  }

const shelf =
  (low: boolean) =>
  (t: Terms): Poly => {
    const { f, A, cos } = t
    if (!inside(t)) return f >= 1 === low ? gain(A * A) : PASS
    // the slope of a shelf is fixed at 1
    const k2 = 2 * Math.sqrt(A) * ((t.sin / 2) * Math.SQRT2)
    const s = low ? 1 : -1
    return {
      b: [
        A * (A + 1 - s * (A - 1) * cos + k2),
        s * 2 * A * (A - 1 - s * (A + 1) * cos),
        A * (A + 1 - s * (A - 1) * cos - k2),
      ],
      a: [
        A + 1 + s * (A - 1) * cos + k2,
        -s * 2 * (A - 1 + s * (A + 1) * cos),
        A + 1 + s * (A - 1) * cos - k2,
      ],
    }
  }

/**
 * The coefficients of each type of biquad filter, as a browser makes them. Not divided by `a0`.
 * Where `f` or `Q` is at an end the filter is a special one, and the browser says what each is.
 */
const FILTERS: Record<BiquadFilterType, (t: Terms) => Poly> = {
  lowpass: resonant(true),
  highpass: resonant(false),
  bandpass: narrow(BLOCK, PASS, (alpha, { cos }) => ({
    b: [alpha, 0, -alpha],
    a: [1 + alpha, -2 * cos, 1 - alpha],
  })),
  notch: narrow(PASS, BLOCK, (alpha, { cos }) => ({
    b: [1, -2 * cos, 1],
    a: [1 + alpha, -2 * cos, 1 - alpha],
  })),
  allpass: narrow(PASS, gain(-1), (alpha, { cos }) => ({
    b: [1 - alpha, -2 * cos, 1 + alpha],
    a: [1 + alpha, -2 * cos, 1 - alpha],
  })),
  peaking: (t) =>
    inside(t)
      ? narrow(PASS, gain(t.A * t.A), (alpha, { A, cos }) => ({
          b: [1 + alpha * A, -2 * cos, 1 - alpha * A],
          a: [1 + alpha / A, -2 * cos, 1 - alpha / A],
        }))(t)
      : PASS,
  lowshelf: shelf(true),
  highshelf: shelf(false),
}

/**
 * The gain in dB at each of these places of the axis. It is worked out and not asked of a
 * `BiquadFilterNode`: asking each time of a node that is new leaks (a context that never renders
 * never lets go of its nodes, about 37 KB each, and a view asks hundreds a second), and asking
 * of one that is kept gets slower with every answer, as it keeps a list of what was set.
 */
export function responseAt(values: FilterValues, xs: readonly number[]): Float32Array {
  const taken = (name: keyof typeof LIMITS) =>
    Number.isFinite(values[name]) ? within(values[name], LIMITS[name].min, LIMITS[name].max) : 0
  const hz = taken('frequency') * 2 ** (taken('detune') / 1200)
  const f = within(hz / NYQUIST, 0, 1)
  const { b, a } = FILTERS[values.type]({
    f,
    Q: taken('Q'),
    A: 10 ** (taken('gain') / 40),
    cos: Math.cos(Math.PI * f),
    sin: Math.sin(Math.PI * f),
  })
  return Float32Array.from(xs, (x) => {
    const w = (Math.PI * frequencyAt(x)) / NYQUIST
    const db = 20 * Math.log10(magnitude(b, w) / magnitude(a, w))
    // right on a very narrow resonance it is Infinity, which is the top
    return Number.isNaN(db) ? -RANGE : within(db, -RANGE, RANGE)
  })
}

export interface Coefficients {
  feedforward: number[]
  feedback: number[]
  sampleRate: number
}

/** How much a polynomial of coefficients makes of the angle `w`. */
const magnitude = (c: readonly number[], w: number) => {
  let re = 0
  let im = 0
  for (const [n, k] of c.entries()) {
    re += k * Math.cos(w * n)
    im -= k * Math.sin(w * n)
  }
  return Math.hypot(re, im)
}

/** The gain in dB of an IIR filter at these places of the axis, from its coefficients. */
export function iirResponseAt(
  { feedforward, feedback, sampleRate }: Coefficients,
  xs: readonly number[],
) {
  return Float32Array.from(xs, (x) => {
    // up to the Nyquist frequency, where it is not heard any more
    const w = (2 * Math.PI * Math.min(frequencyAt(x), sampleRate / 2)) / sampleRate
    const db = 20 * Math.log10(magnitude(feedforward, w) / magnitude(feedback, w))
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

/** How much a piece asks for a sample: for how far its middle is off the line between its ends. */
const need = ({ from, to, middle }: Piece) =>
  to.x - from.x <= SEGMENTS.curveFinest ? -1 : Math.abs(middle.db - (from.db + to.db) / 2)

/**
 * The curve as `count` samples, close together where it bends, and one right at the
 * centre, so that a spike of any width is there.
 */
export const samples = (values: FilterValues, count: number) =>
  sampled((xs) => responseAt(values, xs), count, centerX(values))

/** The same for any way to ask for the gains in dB at places of the axis. */
export function sampled(
  ask: (xs: number[]) => ArrayLike<number>,
  count: number,
  center?: number,
): Sample[] {
  const read = (xs: number[]) => {
    const db = ask(xs)
    return xs.map((x, i): Sample => ({ x, db: db[i]! }))
  }
  const pieces = (ends: [Sample, Sample][]) => {
    const middles = read(ends.map(([from, to]) => (from.x + to.x) / 2))
    return ends.map(([from, to], i): Piece => ({ from, to, middle: middles[i]! }))
  }
  const even = Array.from({ length: SEGMENTS.curveStart }, (_, i) => i / (SEGMENTS.curveStart - 1))
  const found = read(
    [...new Set(center === undefined ? even : [...even, center])].toSorted((a, b) => a - b),
  )
  let open = pieces(found.slice(1).map((to, i) => [found[i]!, to]))
  // up to `count`, and no more than the curve needs: a flat part is a few long pieces
  while (found.length < count) {
    open = open.toSorted((a, b) => need(b) - need(a))
    const wanted = open.findIndex((piece) => need(piece) <= SEGMENTS.curveTolerance)
    const split = open.splice(
      0,
      Math.min(SEGMENTS.curveBatch, count - found.length, wanted < 0 ? open.length : wanted),
    )
    if (!split.length) break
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
