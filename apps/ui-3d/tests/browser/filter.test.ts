import { expect, test } from 'vite-plus/test'
import {
  centerX,
  RANGE,
  response,
  responseAt,
  samples,
  type FilterValues,
} from '../../src/nodes/filter-response.ts'

const lowpass: FilterValues = { type: 'lowpass', frequency: 1000, Q: 0, gain: 0, detune: 0 }

test('the response of a filter in dB', () => {
  const low = response(lowpass, 64)
  expect(low).toHaveLength(64)
  expect(Math.abs(low[0]!)).toBeLessThan(0.5)
  expect(low[63]).toBeLessThan(-20)
  const high = response({ ...lowpass, type: 'highpass' }, 64)
  expect(high[0]).toBeLessThan(-20)
  expect(Math.abs(high[63]!)).toBeLessThan(0.5)
})

test('stays within ±24 dB, whatever the values are', () => {
  for (const values of [
    { ...lowpass, Q: 1000 },
    { ...lowpass, type: 'notch' as const, Q: 0.0001 },
    { ...lowpass, frequency: 1e9, detune: Number.NaN },
  ])
    for (const db of response(values, 32)) {
      expect(db).toBeGreaterThanOrEqual(-24)
      expect(db).toBeLessThanOrEqual(24)
    }
})

const narrow: FilterValues = { type: 'bandpass', frequency: 603, Q: 406, gain: 0, detune: 0 }

test('a narrow spike is never missed', () => {
  for (const Q of [30, 406, 1000])
    for (const frequency of [21, 603, 4321, 19_000]) {
      const found = samples({ ...narrow, Q, frequency }, 96)
      expect(found.length).toBeLessThanOrEqual(96)
      expect(Math.max(...found.map((s) => s.db))).toBeGreaterThan(-0.5)
      const notch = samples({ ...narrow, type: 'notch', Q, frequency }, 96)
      expect(Math.min(...notch.map((s) => s.db))).toBeLessThan(-20)
    }
})

test('the centre is a sample, detune included', () => {
  const values = { ...narrow, detune: 700 }
  const found = samples(values, 96)
  expect(found.map((s) => s.x)).toContain(centerX(values))
  const [peak] = found.toSorted((a, b) => b.db - a.db)
  expect(peak!.x).toBeCloseTo(centerX(values), 3)
})

test('samples rise along the axis, also beyond its ends', () => {
  for (const frequency of [0, 5, 20, 20_000, 1e6]) {
    const xs = samples({ ...narrow, frequency }, 96).map((s) => s.x)
    expect(xs.length).toBeLessThanOrEqual(96)
    expect(xs.every((x, i) => i === 0 || x > xs[i - 1]!)).toBe(true)
    expect([xs[0], xs.at(-1)]).toEqual([0, 1])
  }
})

test('the dot of a resonance too high to be a number is at the top, not at the bottom', () => {
  // frequencies at which the browser answers Infinity
  for (const type of ['lowpass', 'highpass'] as const)
    for (const frequency of [12_000, 12_027.1, 12_066.65]) {
      const values = { ...lowpass, type, frequency, Q: 649 }
      expect(responseAt(values, [centerX(values)])[0], `${type} ${frequency}`).toBe(RANGE)
    }
})

test('a flat part of the curve is a few long pieces, a bend has more', () => {
  const flat = samples({ ...lowpass, frequency: 20_000, Q: 0 }, 96)
  const bent = samples({ ...lowpass, Q: 12 }, 96)
  expect(flat.length).toBeLessThan(30)
  expect(bent.length).toBeGreaterThan(flat.length)
  // never further from the curve than a sample can tell
  for (const values of [
    lowpass,
    { ...lowpass, Q: 12 },
    { ...lowpass, type: 'peaking' as const, gain: 12 },
  ]) {
    const found = samples(values, 96)
    const mids = found.slice(1).map((s, i) => (s.x + found[i]!.x) / 2)
    const real = responseAt(values, mids)
    for (const [i, db] of real.entries())
      expect(Math.abs(db - (found[i]!.db + found[i + 1]!.db) / 2)).toBeLessThan(0.5)
  }
})
