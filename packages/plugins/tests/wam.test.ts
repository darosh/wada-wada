import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { createTransport } from '@wada-wada/transport'
import { followWam, preloadWam, wamParam, type WamTarget } from '../src/wam.ts'

/** The little of node's `process` that is used here. */
interface Process {
  listeners(event: string): ((...args: unknown[]) => void)[]
  removeAllListeners(event: string): void
  once(event: string, listener: (...args: unknown[]) => void): void
  on(event: string, listener: (...args: unknown[]) => void): void
}

class FakeSource {
  offset = { value: 0 }
  connect = vi.fn()
  start = vi.fn()
}
let sources: FakeSource[]
class FakeMeter {
  fftSize: number
  constructor(_ctx: unknown, opts: { fftSize: number }) {
    this.fftSize = opts.fftSize
  }
  /** The signal is what the source's offset says. */
  getFloatTimeDomainData(out: Float32Array) {
    out.fill(sources[0]!.offset.value)
  }
}

beforeEach(() => {
  sources = []
  vi.useFakeTimers()
  vi.stubGlobal(
    'ConstantSourceNode',
    class extends FakeSource {
      constructor() {
        super()
        sources.push(this)
      }
    },
  )
  vi.stubGlobal('AnalyserNode', FakeMeter)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (globalThis as { __w?: unknown }).__w
})

function target(
  infos: Record<string, { minValue: number; maxValue: number; type?: string }>,
  values: Record<string, { value: number }> = {},
) {
  const context = { state: 'running' }
  const set = vi.fn(async (_values: Record<string, { value: number }>) => {})
  const node = {
    context,
    getParameterInfo: async () => infos,
    getParameterValues: async () => values,
    setParameterValues: set,
  } as unknown as WamTarget
  return { node, context, set }
}
/** Lets the module answer. */
const answered = () => vi.advanceTimersByTimeAsync(0)

test('starts at the value the module has, and tells what is moved', async () => {
  const { node, set } = target({ speed: { minValue: 0, maxValue: 10 } }, { speed: { value: 2 } })
  const param = wamParam(node, 'speed')
  expect(sources[0]!.start).toHaveBeenCalled()
  await answered()
  expect(param.value).toBe(2)
  // told nothing at first: it is the value that the module has
  await vi.advanceTimersByTimeAsync(50)
  expect(set).not.toHaveBeenCalled()
  param.value = 4
  await vi.advanceTimersByTimeAsync(10)
  expect(set).toHaveBeenCalledExactlyOnceWith({
    speed: { id: 'speed', value: 4, normalized: false },
  })
  // and not again while it stays
  await vi.advanceTimersByTimeAsync(100)
  expect(set).toHaveBeenCalledTimes(1)
})

test('what was set before the module answered is kept', async () => {
  const { node, set } = target({ a: { minValue: 0, maxValue: 10 } }, { a: { value: 7 } })
  const param = wamParam(node, 'a')
  param.value = 3
  await answered()
  expect(param.value).toBe(3)
  await vi.advanceTimersByTimeAsync(50)
  expect(set).not.toHaveBeenCalled()
})

test('a module that does not say the value starts at 0', async () => {
  const { node } = target({ a: { minValue: 0, maxValue: 10 } })
  const param = wamParam(node, 'a')
  await answered()
  expect(param.value).toBe(0)
})

test('the value is held to the range', async () => {
  const { node, set } = target({ a: { minValue: 1, maxValue: 5, type: 'float' } })
  const param = wamParam(node, 'a')
  await answered()
  param.value = 9
  await vi.advanceTimersByTimeAsync(10)
  param.value = -9
  await vi.advanceTimersByTimeAsync(10)
  expect(set.mock.calls.map((c) => (c[0] as any).a.value)).toEqual([5, 1])
})

test('a whole number where the parameter is one', async () => {
  const { node, set } = target({ a: { minValue: 0, maxValue: 10, type: 'int' } })
  const param = wamParam(node, 'a')
  await answered()
  param.value = 2.6
  await vi.advanceTimersByTimeAsync(10)
  expect((set.mock.calls[0]![0] as any).a.value).toBe(3)
})

test('what is not a number is not told', async () => {
  const { node, set } = target({ a: { minValue: 0, maxValue: 10 } })
  const param = wamParam(node, 'a')
  await answered()
  param.value = Number.NaN
  await vi.advanceTimersByTimeAsync(50)
  expect(set).not.toHaveBeenCalled()
})

test('the rate is how often it is read', async () => {
  const { node, set } = target({ a: { minValue: 0, maxValue: 10 } })
  const param = wamParam(node, 'a', { rate: 10 })
  await answered()
  param.value = 5
  await vi.advanceTimersByTimeAsync(50)
  expect(set).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(50)
  expect(set).toHaveBeenCalledTimes(1)
})

test('stops reading when the context is closed', async () => {
  const { node, set, context } = target({ a: { minValue: 0, maxValue: 10 } })
  const param = wamParam(node, 'a')
  await answered()
  context.state = 'closed'
  param.value = 5
  await vi.advanceTimersByTimeAsync(100)
  expect(set).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

test('the app is told of the param, when it reads the graph', () => {
  const wamParamHook = vi.fn()
  ;(globalThis as { __w?: unknown }).__w = {}
  const { node } = target({ a: { minValue: 0, maxValue: 1 } })
  wamParam(node, 'a') // a hook without the function is fine
  ;(globalThis as { __w?: unknown }).__w = { wamParam: wamParamHook }
  wamParam(node, 'a')
  expect(wamParamHook).toHaveBeenCalledWith(sources[1], expect.anything(), node, 'a')
})

test('a parameter that the module does not have is an error', async () => {
  // the runtime package has no node types
  const process = (globalThis as unknown as { process: Process }).process
  const { node } = target({})
  // the error is of a promise that nobody holds: take it here and not as a failure of the run
  const listeners = process.listeners('unhandledRejection')
  process.removeAllListeners('unhandledRejection')
  const caught = new Promise<Error>((resolve) =>
    process.once('unhandledRejection', resolve as never),
  )
  try {
    wamParam(node, 'nope')
    await vi.advanceTimersByTimeAsync(0)
    vi.useRealTimers()
    expect((await caught).message).toBe('the module has no parameter "nope"')
  } finally {
    for (const l of listeners) process.on('unhandledRejection', l)
  }
})

test('preloadWam gives what each module exports first, in the order of the URLs', async () => {
  const [a, b] = await preloadWam([
    'data:text/javascript,export default "first"',
    'data:text/javascript,export default 2',
  ])
  expect([a, b]).toEqual(['first', 2])
})

// following a transport

function followed(options: { bpm?: number; signature?: [number, number] } = {}) {
  const ctx = { currentTime: 10 }
  const ticks: (() => void)[] = []
  const timer = (fn: () => void) => {
    ticks.push(fn)
    return () => void ticks.splice(ticks.indexOf(fn), 1)
  }
  const transport = createTransport(ctx, { bpm: 120, ...options, timer })
  const told: { type: string; time: number; data: Record<string, number | boolean> }[] = []
  const node = {
    context: ctx as unknown as BaseAudioContext,
    scheduleEvents: (...events: (typeof told)[number][]) => void told.push(...events),
  }
  const stop = followWam(node, transport)
  const run = (until: number) => {
    for (; ctx.currentTime < until; ctx.currentTime += 0.025) for (const t of Array.from(ticks)) t()
  }
  return { ctx, transport, told, stop, run }
}

test('a module is told the transport that it is on when it starts to follow, and at its play and stop', () => {
  const { ctx, transport, told } = followed()
  expect(told.at(-1)!.data).toMatchObject({ playing: false, tempo: 120, currentBar: 0 })
  transport.play()
  expect(told.at(-1)).toMatchObject({
    type: 'wam-transport',
    data: {
      playing: true,
      currentBar: 0,
      currentBarStarted: 10,
      timeSigNumerator: 4,
      timeSigDenominator: 4,
    },
  })
  ctx.currentTime = 11
  transport.stop()
  expect(told.at(-1)!.data).toMatchObject({ playing: false, currentBar: 0 })
})

test('the bar that it is in and when it began are told as the tempo changes', () => {
  const { ctx, transport, told, run } = followed()
  transport.play()
  // 120 bpm: a bar of 4 beats is 2 seconds, and 3.5 seconds in is the middle of the second
  run(13.5)
  transport.bpm = 60
  const last = told.at(-1)!.data
  expect(last.tempo).toBe(60)
  expect(last.currentBar).toBe(1)
  // what the module makes of it is where the transport is: 7 beats in, at the time that it was changed
  const beat =
    (last.currentBar as number) * 4 +
    ((ctx.currentTime - (last.currentBarStarted as number)) * 60) / 60
  expect(beat).toBeCloseTo(7, 0)
})

test('each bar is told as it begins, ahead of its time, and the signature is that of the transport', () => {
  const { transport, told, run } = followed({ signature: [3, 4] })
  transport.play()
  run(14.5)
  const bars = told.filter((t) => t.data.currentBar !== undefined && t.time >= 10)
  const starts = bars.filter((t) => Math.abs((t.data.currentBarStarted as number) - t.time) < 1e-6)
  // 3 beats of 0.5 s: a bar every 1.5 s; the one at 14.5 is told ahead of it, as the run ends a moment before
  const once = [...new Map(starts.map((t) => [t.data.currentBar, t])).values()]
  expect(once.map((t) => [t.data.currentBar, Number(t.time.toFixed(2))])).toEqual([
    [0, 10],
    [1, 11.5],
    [2, 13],
    [3, 14.5],
  ])
  expect(told.at(-1)!.data).toMatchObject({ timeSigNumerator: 3, timeSigDenominator: 4 })
})

test('a module that is gone does not stop the transport, and what ends the following is told no more', () => {
  const ctx = { currentTime: 0 }
  const transport = createTransport(ctx, { timer: () => () => {} })
  const calls: unknown[] = []
  let broken = false
  const stop = followWam(
    {
      context: ctx as unknown as BaseAudioContext,
      scheduleEvents: (...e) => {
        if (broken) throw new Error('gone')
        calls.push(e)
      },
    },
    transport,
  )
  broken = true
  expect(() => transport.play()).not.toThrow()
  broken = false
  stop()
  const before = calls.length
  transport.stop()
  expect(calls.length).toBe(before)
})

test('what the transport does after a bar was told ahead is told after it, so that the module ends with the newer word', () => {
  const { ctx, transport, told, run } = followed()
  transport.play()
  // 120 bpm, a bar every 2 s: the bar at 12 is told at 11.9 or so
  run(11.95)
  const ahead = told.filter((t) => t.time > ctx.currentTime)
  expect(ahead.length).toBeGreaterThan(0)
  transport.stop()
  const last = told.at(-1)!
  expect(last.data.playing).toBe(false)
  // not before what was told ahead of it
  expect(last.time).toBeGreaterThanOrEqual(Math.max(...ahead.map((t) => t.time)))
  const times = told.map((t) => t.time)
  expect(times).toEqual([...times].sort((a, b) => a - b))
})
