import { expect, test } from 'vite-plus/test'
import { level, smooth } from '../src/signal.ts'

test('a level is within 0 and 1, on a log scale', () => {
  expect(level(0, 'audio')).toBe(0)
  expect(level(1, 'audio')).toBe(1)
  expect(level(0.1, 'audio')).toBeGreaterThan(0.2)
  expect(level(0.1, 'audio')).toBeLessThan(0.35)
  // modulation can be in the hundreds
  expect(level(999, 'modulation')).toBe(1)
  expect(level(1e9, 'modulation')).toBe(1)
  expect(level(1, 'event')).toBe(0)
})

test('what is no peak gives no level', () => {
  for (const peak of [Number.NaN, Infinity, -1]) {
    expect(level(peak, 'audio')).toBe(0)
    expect(level(peak, 'modulation')).toBe(0)
  }
})

test('a level rises at once and falls slowly', () => {
  expect(smooth(0, 1, 16)).toBe(1)
  expect(smooth(1, 0, 150)).toBeCloseTo(Math.exp(-1))
  // back from a tab in the background
  expect(smooth(1, 0, 60_000)).toBeCloseTo(0)
})
