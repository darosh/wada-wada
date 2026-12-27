import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { preloadWam, wamParam, type WamTarget } from '../src/wam.ts'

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
