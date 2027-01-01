// Pictures of what plays: of the output, analysers, buffers and custom waves.
import type { NodeLive } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { analyser } from '../src/nodes/analyser.ts'
import { buffer } from '../src/nodes/buffer.ts'
import { convolver } from '../src/nodes/convolver.ts'
import { iirResponseAt } from '../src/nodes/filter-response.ts'
import { iir } from '../src/nodes/iir.ts'
import { kindOf } from '../src/nodes/index.ts'
import { oscillator } from '../src/nodes/oscillator.ts'
import { CHOOSING, output } from '../src/nodes/output.ts'
import { themeOf } from '../src/theme.ts'

const look = {
  theme: themeOf('neon'),
  palette: themeOf('neon').palette(''),
  off: new Set<string>(),
  chosen: true,
  time: 0,
}
const live = (more: Partial<NodeLive> = {}): NodeLive => ({
  created: 1,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  ...more,
})

test('an output names what it runs at', () => {
  expect(output.read(live())).toBeUndefined()
  const values = output.read(
    live({
      output: {
        sampleRate: 48_000,
        baseLatency: 256 / 48_000,
        outputLatency: 0.024,
        channels: 2,
        maxChannels: 8,
        device: '',
        sinkable: true,
      },
    }),
  )!
  expect(output.anchors(values).map((a) => a.text)).toEqual([
    '48 kHz',
    '256 samples',
    '24 ms',
    '2 of 8 ch',
    'default device',
  ])
  expect(output.anchors({ ...values, device: 'BlackHole 16ch' }).at(-1)?.text).toBe(
    'BlackHole 16ch',
  )
})

test('a click on the device of an output asks to choose one, where it can', () => {
  const values = output.read(
    live({
      output: {
        sampleRate: 48_000,
        baseLatency: 0.005,
        outputLatency: 0,
        channels: 2,
        maxChannels: 2,
        sinkable: true,
      },
    }),
  )!
  expect(output.zoneAt({ x: 0, y: 0.8 }, false)).toBe('device')
  expect(output.zoneAt({ x: 0, y: 0 }, false)).toBeUndefined()
  expect(output.click?.('device', values, new Set())).toMatchObject({ device: CHOOSING })
  expect(output.click?.('device', { ...values, sinkable: false }, new Set())).toBeUndefined()
})

const analysed = live({
  settings: {
    fftSize: { value: 2048 },
    smoothingTimeConstant: { value: 0.8 },
    minDecibels: { value: -100 },
    maxDecibels: { value: -30 },
  },
  analysis: { wave: Array(128).fill(0.5), spectrum: Array(64).fill(0.25) },
})

test('an analyser keeps its mode while it is read again', () => {
  const first = analyser.read(analysed)!
  expect(first.mode).toBe('wave')
  const turned = analyser.click!('mode', first, new Set())!
  expect(turned.mode).toBe('spectrum')
  expect(analyser.read(analysed, turned)!.mode).toBe('spectrum')
  expect(analyser.shapes(first, look).length).toBeGreaterThan(0)
  expect(analyser.shapes(turned, look).length).toBeGreaterThan(0)
  // the mode is not in the code: it is a prop that the app keeps in the @wada block
  expect(analyser.props).toContain('mode')
})

test('the properties of an analyser stay what the browser takes', () => {
  const values = analyser.read(analysed)!
  expect(analyser.step('fftSize', values, 31).fftSize).toBe(4096)
  expect(analyser.step('fftSize', values, 10_000).fftSize).toBe(32_768)
  expect(analyser.step('fftSize', values, -10_000).fftSize).toBe(32)
  expect(analyser.step('smoothingTimeConstant', values, 10_000).smoothingTimeConstant).toBe(1)
  expect(analyser.step('minDecibels', values, 10_000).minDecibels).toBe(-31)
  expect(analyser.step('maxDecibels', values, -10_000).maxDecibels).toBe(-99)
  expect(analyser.step('mode', values, 40).mode).toBe('spectrum')
})

test('a buffer source shows its peaks, and nothing without a buffer', () => {
  expect(buffer.read(live())).toBeUndefined()
  const values = buffer.read(
    live({
      peaks: [0.1, 0.5, 0],
      settings: { buffer: { data: 'AudioBuffer, 1.50 s' } },
    }),
  )!
  const shapes = buffer.shapes(values, look)
  expect(shapes).toHaveLength(5)
  const high = shapes.slice(0, 3).map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1)))
  expect(high[1]).toBeGreaterThan(high[0]!)
  expect(high[2]).toBeGreaterThan(0)
  expect(buffer.anchors(values).map((a) => a.text)).toEqual(['1.50 s'])
})

const shapesOf = (peaks: number[]) =>
  buffer.shapes(buffer.read(live({ peaks, settings: {} }))!, look)

test('the picture of a buffer is the same on both sides, and its caps keep their mesh', () => {
  const spans = (peaks: number[]) => {
    const xs = shapesOf(peaks).flatMap((s) => [...s.positions].filter((_, i) => i % 3 === 0))
    return [Math.min(...xs), Math.max(...xs)] as const
  }
  const [from, to] = spans([1, 1, 1, 1])
  expect(from + to).toBeCloseTo(0)
  const [top, bottom] = [shapesOf([1, 0.2, 0.7]).at(-2)!, shapesOf([0, 0, 0]).at(-1)!]
  expect(top.positions).toHaveLength(bottom.positions.length)
  expect(top.indices).toEqual(bottom.indices)
})

test('a convolver shows the matrix that is in action, and its name without one', () => {
  expect(kindOf('ConvolverNode')).toBe(convolver)
  expect(convolver.read(live())).toBeUndefined()
  const values = convolver.read(live({ channels: { input: 2, buffer: 4 } }))!
  expect(convolver.shapes(values, look).length).toBeGreaterThan(0)
  expect(convolver.anchors(values).map((a) => a.text)).toEqual(['2 in', '4 ch', '2 out'])
  const none = convolver.read(live({ channels: { input: 1, buffer: 0 } }))!
  expect(convolver.anchors(none).map((a) => a.text)).toEqual(['1 in', 'no response', '1 out'])
})

test('an IIR filter draws the response of its coefficients', () => {
  expect(kindOf('IIRFilterNode')).toBe(iir)
  expect(iir.read(live())).toBeUndefined()
  // a one-pole low pass at about 1 kHz: flat at the bottom, falling at the top
  const coefficients = { feedforward: [0.12], feedback: [1, -0.88], sampleRate: 48_000 }
  const db = iirResponseAt(coefficients, [0, 0.75, 1])
  expect(db[0]).toBeCloseTo(0, 0)
  expect(db[1]!).toBeLessThan(-3)
  expect(db[2]!).toBeLessThan(db[1]!)
  // a pure gain is flat, and a zero on the axis is the bottom, not a break
  expect([...iirResponseAt({ ...coefficients, feedforward: [2], feedback: [1] }, [0, 1])]).toEqual([
    expect.closeTo(6.02, 1),
    expect.closeTo(6.02, 1),
  ])
  expect(iirResponseAt({ ...coefficients, feedforward: [0], feedback: [1] }, [0.5])[0]).toBe(-24)
  const values = iir.read(live({ coefficients }))!
  expect(iir.shapes(values, look).length).toBeGreaterThan(0)
  expect(iir.anchors(values).map((a) => a.text)).toEqual([])
})

test('a custom wave of an oscillator is drawn from its cycle', () => {
  const values = oscillator.read(
    live({
      params: { frequency: { value: 440, default: 440 }, detune: { value: 0, default: 0 } },
      settings: { type: { data: 'PeriodicWave' } },
      cycle: Array.from({ length: 128 }, (_, i) => (i < 64 ? 1 : -1)),
    }),
  )!
  expect(oscillator.anchors(values).find((a) => a.param === 'type')!.text).toBe('custom')
  const wave = oscillator.shapes(values, look).find((s) => s.key === 'wave')!
  const heights = [...wave.positions].filter((_, i) => i % 3 === 1)
  expect(Math.max(...heights)).toBeGreaterThan(0.2)
  expect(Math.min(...heights)).toBeLessThan(-0.2)
  expect(oscillator.unused!(values)).toEqual(['type'])
})
