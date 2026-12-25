import { expect, test } from 'vite-plus/test'
import { valueText } from '../src/nodes/worklet.ts'

test('a choice is shown by its name, a switch as on and off, and a number with its units', () => {
  expect(valueText(1, { type: 'choice', choices: ['tri', 'saw', 'square'] })).toBe('saw')
  expect(valueText(5, { type: 'choice', choices: ['a'] })).toBe('5')
  expect(valueText(1, { type: 'boolean' })).toBe('on')
  expect(valueText(0, { type: 'boolean' })).toBe('off')
  expect(valueText(1200, { type: 'float', units: 'Hz' })).toBe('1200 Hz')
  expect(valueText(0.35, undefined)).toBe('0.35')
})

test('a choice or a switch is moved by whole numbers, a float by any', async () => {
  const { worklet } = await import('../src/nodes/worklet.ts')
  const live = (type: 'float' | 'choice', max: number) =>
    worklet.read!({
      params: { p: { value: 0, default: 0, min: 0, max, type, choices: ['a', 'b', 'c'] } },
    } as never)
  const choice = live('choice', 2)
  for (const pixels of [3, 17, 40, 90, 400]) {
    const next = worklet.step('p', choice!, pixels) as Record<string, number>
    expect(Number.isInteger(next.p)).toBe(true)
    expect(next.p).toBeLessThanOrEqual(2)
  }
  const float = worklet.step('p', live('float', 2)!, 20) as Record<string, number>
  expect(Number.isInteger(float.p)).toBe(false)
})

const meta = (type: 'choice' | 'boolean' | 'float', choices?: string[]) =>
  ({ value: 0, default: 0, type, choices }) as never

test('the debug view writes a choice by its name, cut to a row, and a switch as on and off', async () => {
  const { figure } = await import('../src/tech/scene.ts')
  expect(figure(1, meta('choice', ['sine', 'saw']))).toBe('saw')
  expect(figure(0, meta('boolean'))).toBe('off')
  expect(figure(0, meta('choice', ['a very long name of a preset']))).toMatch(/…$/)
  expect(figure(0.1234567, meta('float'))).toBe('0.1235')
  expect(figure(0.5)).toBe('0.5')
})
