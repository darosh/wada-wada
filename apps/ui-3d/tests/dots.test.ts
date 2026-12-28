import { expect, test } from 'vite-plus/test'
import { LINK } from '../src/config.ts'
import { dotsOf, glowOf } from '../src/scene-shapes.ts'

test('a stronger signal has a longer and brighter trail', () => {
  const faint = dotsOf(0.1, false)
  const full = dotsOf(1, false)
  expect(full.tail).toBeGreaterThan(faint.tail)
  expect(full.reach).toBeGreaterThan(faint.reach)
  expect(full.tail).toBeCloseTo(LINK.flow.tail.most)
})

test('no signal shows no dots, and the dots off show none either', () => {
  expect(dotsOf(0, false).seen).toBe(0)
  expect(dotsOf(1, false, false).seen).toBe(0)
  expect(dotsOf(1, false).seen).toBe(1)
})

test('a dashed link has its trail boosted', () => {
  expect(dotsOf(0.5, true).tail).toBeCloseTo(dotsOf(0.5, false).tail * LINK.flow.dashed.tail)
  expect(dotsOf(0.5, true).reach).toBeCloseTo(dotsOf(0.5, false).reach * LINK.flow.dashed.reach)
})

test('a link glows as the Flow FX asks', () => {
  expect(glowOf(true)).toBe(LINK.glowFlow)
  expect(glowOf(false)).toBe(LINK.glow)
})
