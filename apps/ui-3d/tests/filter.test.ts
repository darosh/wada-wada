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

test('the curve of a filter is the same size at any setting, so that its mesh is only moved', async () => {
  const { filter } = await import('../src/nodes/filter.ts')
  const { themeOf } = await import('../src/theme.ts')
  const theme = themeOf('neon')
  const look = {
    theme,
    palette: theme.palette('BiquadFilterNode'),
    off: new Set<string>(),
    chosen: false,
    time: 0,
  }
  const sizes = new Set<number>()
  for (const type of ['lowpass', 'peaking', 'notch', 'allpass', 'highshelf'] as const)
    for (const [frequency, Q, gain] of [
      [20, 0.0001, 0],
      [440, 1, 12],
      [5000, 30, -24],
      [20_000, 1000, 0],
    ] as const) {
      const curve = filter
        .shapes({ type, frequency, Q, gain, detune: 0 }, look)
        .find((s) => s.key === 'curve')!
      sizes.add(curve.positions.length)
      expect([...curve.positions].every(Number.isFinite)).toBe(true)
    }
  expect(sizes.size).toBe(1)
})
