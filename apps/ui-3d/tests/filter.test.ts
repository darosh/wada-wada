import { expect, test } from 'vite-plus/test'
import { frequencyAt, xOf } from '../src/nodes/filter-response.ts'

test('the frequency axis is logarithmic from 20 Hz to 20 kHz', () => {
  expect(frequencyAt(0)).toBeCloseTo(20)
  expect(frequencyAt(1)).toBeCloseTo(20_000)
  expect(frequencyAt(0.5)).toBeCloseTo(632.46, 1)
  expect(xOf(frequencyAt(0.3))).toBeCloseTo(0.3)
  expect(frequencyAt(-1)).toBeCloseTo(20)
  expect(frequencyAt(2)).toBeCloseTo(20_000)
  expect(xOf(0)).toBe(0)
  expect(xOf(1e9)).toBe(1)
})
