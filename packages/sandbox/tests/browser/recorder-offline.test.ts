// The recorder on an OfflineAudioContext: takes by frame numbers, the way the offline driver steps the render.
// Findings of the spike (Chromium): a message to the worklet is delivered at the NEXT suspend stop, never sooner, and the take
// begins on that frame (one asked for an earlier frame loses its head); `suspend(0)` before `startRendering()` is allowed and delivers
// what was posted before the render; lengths of 600 s and 1800 s at 44.1 kHz are constructed.
import { afterEach, expect, test } from 'vite-plus/test'
import { recorder, type Taken } from '../../../runtime/src/record.ts'

const RATE = 44100
const QUANTUM = 128
afterEach(() => (globalThis.__wadaOffline = undefined))

/** What the driver does: waits for the recorders, stops at 0 and a quantum after any stop where a take was asked for. */
async function render(
  ctx: OfflineAudioContext,
  seconds: number,
  at: Record<number, () => void> = {},
) {
  const ready: Promise<unknown>[] = []
  let posted = false
  globalThis.__wadaOffline = { ready: (_c, p) => ready.push(p), posted: () => (posted = true) }
  return {
    ready,
    go: async () => {
      // as the driver does: the recorders are there, and what was asked before the render is posted, before it starts
      await Promise.all(ready)
      await new Promise((r) => setTimeout(r))
      const first = ctx.suspend(0)
      const done = ctx.startRendering()
      void done.catch(() => {})
      await first
      for (let frame = 0; frame / RATE < seconds;) {
        at[frame]?.()
        await Promise.all(ready)
        await new Promise((r) => setTimeout(r))
        const later = Object.keys(at)
          .map(Number)
          .filter((k) => k > frame)
        const stop = posted ? frame + QUANTUM : Math.min(frame + 128 * 32, ...later)
        posted = false
        const reached = ctx.suspend(stop / RATE)
        void ctx.resume()
        await reached.catch(() => {})
        frame = stop
      }
    },
  }
}

function setup() {
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: 60 * RATE, sampleRate: RATE })
  const osc = new OscillatorNode(ctx, { frequency: 440 })
  osc.start()
  const got: Taken[] = []
  return { ctx, osc, got, sink: (t: Taken) => void got.push(t) }
}

test('a take with at 0 begins on frame 0', async () => {
  const { ctx, osc, got, sink } = setup()
  const driver = await render(ctx, 2)
  const rec = recorder(ctx, osc, { sink })
  void rec.record('a', { at: 0, seconds: 1 })
  await driver.go()
  expect(got[0]!.firstFrame).toBe(0)
  expect(got[0]!.frames).toBe(RATE)
})

test('a take with no at, asked at a stop, begins a quantum after it', async () => {
  const { ctx, osc, got, sink } = setup()
  const driver = await render(ctx, 3, { 4096: () => void rec.record('b', { seconds: 0.5 }) })
  const rec = recorder(ctx, osc, { sink })
  await driver.go()
  const b = got.find((t) => t.name === 'b')!
  expect(b.firstFrame).toBe(4096 + QUANTUM)
})

test('start without seconds throws RangeError on an offline context and not on a live one', async () => {
  const { ctx, osc } = setup()
  const rec = recorder(ctx, osc, { sink: () => {} })
  expect(() => rec.start('x')).toThrow(RangeError)
  expect(() => rec.start('x', { at: 1 })).toThrow(RangeError)
})

test('takes of 8 s and of 8.0001 s are exact in frames, ending on a quantum or not', async () => {
  const { ctx, osc, got, sink } = setup()
  const driver = await render(ctx, 9)
  const rec = recorder(ctx, osc, { sink })
  void rec.record('a', { at: 0, seconds: 8 })
  void rec.record('b', { at: 0.5, seconds: 8.0001 })
  await driver.go()
  expect(got.find((t) => t.name === 'a')!.frames).toBe(352800)
  expect(got.find((t) => t.name === 'b')!.frames).toBe(Math.round(8.0001 * RATE))
  expect(got.find((t) => t.name === 'b')!.firstFrame).toBe(Math.round(0.5 * RATE))
})

test('takes of two recorders overlap exactly', async () => {
  const { ctx, osc, got, sink } = setup()
  const driver = await render(ctx, 3)
  const one = recorder(ctx, osc, { sink })
  const two = recorder(ctx, osc, { sink })
  void one.record('one', { at: 0.5, seconds: 1 })
  void two.record('two', { at: 1, seconds: 1 })
  await driver.go()
  expect(
    got
      .map((t) => [t.name, t.firstFrame, t.frames])
      .toSorted((a, b) => String(a).localeCompare(String(b))),
  ).toEqual([
    ['one', Math.round(0.5 * RATE), RATE],
    ['two', RATE, RATE],
  ])
})

test('a live context is not touched: a take with no length is allowed', async () => {
  const ctx = new AudioContext()
  const osc = new OscillatorNode(ctx)
  const rec = recorder(ctx, osc, { sink: () => {} })
  const take = rec.start('live')
  void take.stop()
  await ctx.close()
})
