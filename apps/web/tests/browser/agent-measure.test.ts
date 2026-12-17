// The numbers that an agent reads in place of ears.
import { expect, test } from 'vite-plus/test'
import { BANDS, addSpectrum, addStereo, addWave, report, tally } from '../../src/agent/measure.ts'

const sine = (amplitude: number, n = 4800, cycles = 100) =>
  Float32Array.from({ length: n }, (_, i) => amplitude * Math.sin((2 * Math.PI * cycles * i) / n))

test('a sine has its amplitude as peak and 0.707 of it as level', () => {
  const t = tally()
  addWave(t, sine(0.5))
  const r = report(t)
  expect(r.peak).toBeCloseTo(0.5, 2)
  expect(r.rms).toBeCloseTo(0.354, 2)
  expect(r.clipping).toBe(false)
  expect(r.silent).toBe(false)
  expect(Math.abs(r.dc)).toBeLessThan(0.01)
})

test('a signal over full scale clips, and one that sits off zero has an offset', () => {
  const t = tally()
  addWave(t, new Float32Array(100).fill(1.8))
  const r = report(t)
  expect(r.clipping).toBe(true)
  expect(r.peak).toBeCloseTo(1.8, 5)
  expect(r.dc).toBeCloseTo(1.8, 5)
})

test('nothing, or next to nothing, is silent', () => {
  const t = tally()
  addWave(t, new Float32Array(100))
  expect(report(t).silent).toBe(true)
  const faint = tally()
  addWave(faint, sine(0.00001))
  expect(report(faint).silent).toBe(true)
})

test('the same signal on both sides is mono, opposite signals are as wide as can be', () => {
  const left = sine(0.5)
  const same = tally()
  addStereo(same, left, left)
  expect(report(same).correlation).toBeCloseTo(1, 3)
  expect(report(same).width).toBeCloseTo(0, 3)

  const opposite = tally()
  addStereo(
    opposite,
    left,
    left.map((x) => -x),
  )
  expect(report(opposite).correlation).toBeCloseTo(-1, 3)
  expect(report(opposite).width).toBeCloseTo(1, 3)

  // two unrelated signals: no correlation, in between in width
  const apart = tally()
  addStereo(apart, left, sine(0.5, 4800, 37))
  expect(Math.abs(report(apart).correlation!)).toBeLessThan(0.1)
  expect(report(apart).width).toBeGreaterThan(0.6)
  expect(report(apart).width).toBeLessThan(0.8)
})

test('without two channels there is nothing to say of the stereo image', () => {
  const t = tally()
  addWave(t, sine(0.5))
  const r = report(t)
  expect(r.correlation).toBeUndefined()
  expect(r.width).toBeUndefined()
})

test('a tone is in the band that holds its frequency', () => {
  const t = tally()
  const spectrum = new Uint8Array(1024)
  // 1024 bins up to 24 kHz at 48 kHz: bin 43 is near 1 kHz
  spectrum[43] = 255
  addSpectrum(t, spectrum, 48_000)
  const { bands } = report(t)
  expect(bands).toHaveLength(BANDS.length - 1)
  const loudest = bands.indexOf(Math.max(...bands))
  expect(BANDS[loudest]).toBeLessThanOrEqual(1007)
  expect(BANDS[loudest + 1]).toBeGreaterThan(1007)
})
