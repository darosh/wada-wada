// The recorder of the runtime, in the frame and in a page of its own.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { Clock, play } from '../../../runtime/src/index.ts'
import { recorder, type Taken } from '../../../runtime/src/record.ts'
import example from '../../../../examples/script-recording.js?raw'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => {
  sandbox?.dispose()
  globalThis.__wadaRecorder = undefined
  globalThis.__wadaRecording = undefined
  vi.restoreAllMocks()
})

const highest = (all: number[], from: number, to: number) =>
  Math.max(...all.slice(from, to).map(Math.abs))

const running = () =>
  fromClick(async () => {
    const context = new AudioContext()
    await context.resume()
    return context
  })

/** A context with an oscillator, and a recorder of it that keeps what it saves. */
async function page() {
  const got: Taken[] = []
  const ctx = await running()
  const osc = new OscillatorNode(ctx, { frequency: 440 })
  osc.start()
  const rec = recorder(ctx, osc, { sink: (t) => void got.push(t) })
  return { ctx, osc, rec, got }
}

test('in the frame: a take of exact length reaches the hook', async () => {
  const { errors } = await fromClick(() =>
    (sandbox = createSandbox(`
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const amp = new GainNode(ctx, { gain: 0.5 });
osc.connect(amp).connect(ctx.destination);
osc.start();
globalThis.__wadaSink = (t) => {
  let peak = 0
  for (const b of t.blocks) for (const v of b) peak = Math.max(peak, Math.abs(v))
  /** @info took */ console.info(t.name, t.frames, t.rate, t.firstFrame >= 0, peak.toFixed(2))
}
const rec = recorder(ctx, amp);
rec.record('kick', { seconds: 0.25 });
`)).run(),
  )
  expect(errors).toEqual([])
  await vi.waitFor(async () => expect((await sandbox!.live()).says.took).toMatch(/^kick /), {
    timeout: 5000,
  })
  const [, frames, rate, started, peak] = (await sandbox!.live()).says.took!.split(' ')
  expect(Number(frames)).toBe(Math.round(0.25 * Number(rate)))
  expect(started).toBe('true')
  expect(Number(peak)).toBeGreaterThan(0.4)
})

test('in a page of its own: exact start and length, and takes that overlap', async () => {
  const { ctx, rec, got } = await page()
  const at = ctx.currentTime + 0.2
  const a = rec.record('a', { at, seconds: 0.1 })
  const b = rec.start('b')
  await a
  const first = got.find((t) => t.name === 'a')!
  expect(first.frames).toBe(Math.round(0.1 * ctx.sampleRate))
  expect(first.firstFrame).toBe(Math.round(at * ctx.sampleRate))
  const second = await b.stop()
  expect(second.frames).toBeGreaterThan(first.frames)
  await ctx.close()
})

test('a take that begins inside a block keeps every frame that it counts', async () => {
  const { ctx, rec } = await page()
  // an `at` that is not a multiple of the 128 frames of a block, and a length of several buffers
  const taken = await rec.record('late', {
    at: ctx.currentTime + 0.1 + 37 / ctx.sampleRate,
    seconds: 0.5,
  })
  expect(taken.blocks.reduce((n, b) => n + b.length, 0)).toBe(taken.frames * 2)
  await ctx.close()
})

test('a take of the cycles of a clock begins on the cycle where a clip begins, and lasts that many', async () => {
  const { ctx, rec, got } = await page()
  const clock = new Clock(ctx, { cps: 4 })
  const hits: number[] = []
  play('hit', { hit: (time: number) => void hits.push(time) }, { clock })
  // the clip waits for the next whole cycle, and the take is of that cycle on
  const first = Math.ceil(clock.cycle - 1e-9)
  await rec.record('bars', { clock, cycles: 3 })
  const taken = got[0]!
  expect(taken.frames).toBe(Math.round((3 / 4) * ctx.sampleRate))
  // sample exact: the time of the cycle, which is where the first hit of the clip is
  await vi.waitFor(() => expect(hits.length).toBeGreaterThan(0))
  expect(hits[0]).toBeCloseTo(clock.timeOfCycle(first), 6)
  expect(taken.firstFrame).toBe(Math.round(clock.timeOfCycle(first) * ctx.sampleRate))
  clock.stop()
  await ctx.close()
})

test('a take of a clock needs a clock that runs, and not seconds as well', async () => {
  const { ctx, rec } = await page()
  const clock = new Clock(ctx)
  expect(() => rec.start('x', { clock, cycles: 1 })).toThrow('does not run')
  clock.start()
  expect(() => rec.start('x', { clock, seconds: 1 })).toThrow(RangeError)
  expect(() => rec.start('x', { clock, cycles: 0 })).toThrow(RangeError)
  expect(() => rec.start('x', { cycles: 2 })).toThrow(RangeError)
  expect(rec.open).toEqual([])
  clock.stop()
  await ctx.close()
})

test('a fade in and a fade out are in the take that is given, and none is the default', async () => {
  const { ctx, rec, got } = await page()
  await rec.record('plain', { seconds: 0.2 })
  await rec.record('faded', { seconds: 0.2, fadeIn: 0.05, fadeOut: 0.05 })
  const samples = (name: string) => got.find((t) => t.name === name)!.blocks.flatMap((b) => [...b])
  const plain = samples('plain')
  const faded = samples('faded')
  expect(Math.abs(faded[0]!)).toBe(0)
  expect(Math.abs(faded.at(-2)!)).toBe(0)
  const mid = Math.floor(faded.length / 2)
  expect(highest(faded, mid - 200, mid)).toBeGreaterThan(0.5)
  // the plain take starts where the oscillator happens to be, and is not brought down
  expect(highest(plain, plain.length - 400, plain.length)).toBeGreaterThan(0.5)
  await ctx.close()
})

test('a fade that is not a length is refused at once', async () => {
  const { ctx, rec } = await page()
  expect(() => rec.start('x', { fadeIn: -1 })).toThrow(RangeError)
  expect(() => rec.start('x', { fadeOut: Number.NaN })).toThrow(RangeError)
  await ctx.close()
})

test('with the page not letting takes be made, a take is over at once, nothing is taken, nothing is saved', async () => {
  const { ctx, rec, got } = await page()
  globalThis.__wadaRecording = false
  const taken = await rec.record('off', { seconds: 0.2 })
  expect(taken.frames).toBe(0)
  expect(rec.open).toEqual([])
  expect(got).toEqual([])
  globalThis.__wadaRecording = true
  await rec.record('on', { seconds: 0.1 })
  expect(got.map((t) => t.name)).toEqual(['on'])
  await ctx.close()
})

test('a take that is not longer than nothing, or begins before it, is refused at once', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const { ctx, rec } = await page()
  for (const seconds of [0, -1, Number.NaN, Infinity])
    expect(() => rec.start('x', { seconds })).toThrow(RangeError)
  expect(() => rec.start('x', { at: -1 })).toThrow(RangeError)
  expect(rec.open).toEqual([])
  await ctx.close()
})

test('stop twice gives the same take, saved once', async () => {
  const { ctx, rec, got } = await page()
  const take = rec.start('s')
  await new Promise((r) => setTimeout(r, 100))
  const one = await take.stop()
  const two = await take.stop()
  expect(two).toBe(one)
  expect(got).toHaveLength(1)
  await ctx.close()
})

test('a sink that throws does not stop the take that is saved after it', async () => {
  const ctx = await running()
  const osc = new OscillatorNode(ctx)
  osc.start()
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const saved: string[] = []
  const rec = recorder(ctx, osc, {
    sink: (t) => {
      if (t.name === 'bad') throw new Error('disk full')
      saved.push(t.name)
    },
  })
  await Promise.all([rec.record('bad', { seconds: 0.05 }), rec.record('good', { seconds: 0.1 })])
  expect(saved).toEqual(['good'])
  expect(error).toHaveBeenCalledOnce()
  await ctx.close()
})

test('open names the takes that are on, and the hook is told of the node once', async () => {
  const told: unknown[] = []
  globalThis.__wadaRecorder = (node, control) => told.push([node, control])
  const { ctx, rec } = await page()
  const take = rec.start('x')
  expect(rec.open).toEqual(['x'])
  await take.stop()
  expect(rec.open).toEqual([])
  const other = rec.start('y')
  await other.stop()
  expect(told).toHaveLength(1)
  expect((told[0] as unknown[])[1]).toBe(rec)
  await ctx.close()
})

test('a mono source gives the same samples in both channels', async () => {
  const { ctx, rec } = await page()
  const taken = await rec.record('m', { seconds: 0.05 })
  const all = taken.blocks.flatMap((b) => [...b])
  expect(all.length).toBe(taken.frames * 2)
  let peak = 0
  for (let i = 0; i < all.length; i += 2) {
    expect(all[i + 1]).toBe(all[i])
    peak = Math.max(peak, Math.abs(all[i]!))
  }
  expect(peak).toBeGreaterThan(0.5)
  await ctx.close()
})

test('a node that plays nothing still has its take, with its length', async () => {
  const got: Taken[] = []
  const ctx = await running()
  const rec = recorder(ctx, new GainNode(ctx), { sink: (t) => void got.push(t) })
  await rec.record('silence', { seconds: 0.2 })
  expect(got[0]!.frames).toBe(Math.round(0.2 * ctx.sampleRate))
  await ctx.close()
})

test('a context that is suspended can still end its take', async () => {
  const { ctx, rec } = await page()
  const take = rec.start('s')
  await new Promise((r) => setTimeout(r, 100))
  await ctx.suspend()
  const taken = await Promise.race([
    take.stop(),
    new Promise<undefined>((r) => setTimeout(() => r(undefined), 3000)),
  ])
  expect(taken).toBeDefined()
  await ctx.close()
})

test('the example runs in the frame: two takes of 8 seconds reach the hook', async () => {
  const code = example.replace(
    'const ctx = new AudioContext()',
    `const ctx = new AudioContext()
globalThis.__wadaSink = (t) => {
  if (t.name === 'kick-only') {
    /** @info kick */ console.info(t.frames, t.seconds)
  } else {
    /** @info mix */ console.info(t.frames, t.seconds)
  }
}`,
  )
  const { errors } = await fromClick(() => (sandbox = createSandbox(code)).run())
  expect(errors).toEqual([])
  await vi.waitFor(
    async () => {
      const { says } = await sandbox!.live()
      expect(says.kick).toMatch(/^\d+ 8$/)
      expect(says.mix).toMatch(/^\d+ 8$/)
    },
    { timeout: 15_000 },
  )
})
