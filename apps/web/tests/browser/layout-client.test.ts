// The page's side of the layout search, against a worker that says what the test tells it.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { optimizeLayout, type Optimization } from '../../src/layout-ga/client.ts'

class FakeWorker extends EventTarget {
  static all: FakeWorker[] = []
  sent: unknown[] = []
  terminated = false
  constructor() {
    super()
    FakeWorker.all.push(this)
  }
  postMessage(message: unknown) {
    this.sent.push(message)
  }
  terminate() {
    this.terminated = true
  }
  say(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
}

const layout = (cost: number) => ({ cells: { a: [0, 0] }, cost }) as never

function start(config?: object) {
  const states: Optimization[] = []
  const running = optimizeLayout({ nodes: [] } as never, (s) => states.push(s), config as never)
  const worker = FakeWorker.all.at(-1)!
  return { states, running, worker }
}

afterEach(() => {
  FakeWorker.all = []
  vi.unstubAllGlobals()
})

test('the problem and the config are sent to the worker to start', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { worker } = start({ seed: 1 })
  expect(worker.sent).toEqual([{ type: 'start', problem: { nodes: [] }, config: { seed: 1 } }])
})

test('the first best layout is the start, and generations move the progress', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { states, worker } = start()
  // nothing is told before the first layout
  worker.say({ type: 'generation', generation: 1, generations: 10, progress: 0.1 })
  expect(states).toEqual([])
  worker.say({ type: 'best', generation: 0, layout: layout(100) })
  expect(states.at(-1)).toMatchObject({ from: 100, found: 0, done: false, progress: 0 })
  worker.say({ type: 'generation', generation: 3, generations: 10, progress: 0.3 })
  expect(states.at(-1)).toMatchObject({ generation: 3, generations: 10, progress: 0.3 })
  worker.say({ type: 'best', generation: 3, layout: layout(60) })
  expect(states.at(-1)).toMatchObject({ from: 100, found: 3, overall: { cost: 60 } })
  expect(states.at(-1)!.elapsed).toBeGreaterThanOrEqual(0)
})

test('done takes the worker down, with the best of all', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { states, worker } = start()
  worker.say({ type: 'best', generation: 0, layout: layout(100) })
  worker.say({ type: 'done', generation: 10, overall: layout(40), stopped: false })
  expect(states.at(-1)).toMatchObject({ done: true, progress: 1, generation: 10 })
  expect(states.at(-1)!.overall).toMatchObject({ cost: 40 })
  expect(worker.terminated).toBe(true)
})

test('an error of the search or of the worker ends it with the message', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const first = start()
  first.worker.say({ type: 'best', generation: 0, layout: layout(100) })
  first.worker.say({ type: 'error', message: 'the search failed: boom' })
  expect(first.states.at(-1)).toMatchObject({ done: true, error: 'the search failed: boom' })
  expect(first.worker.terminated).toBe(true)

  const second = start()
  second.worker.say({ type: 'best', generation: 0, layout: layout(100) })
  second.worker.dispatchEvent(Object.assign(new Event('error'), { message: 'crash' }))
  expect(second.states.at(-1)).toMatchObject({ done: true, error: 'the search failed: crash' })
  expect(second.worker.terminated).toBe(true)
})

test('cancel takes the worker down', () => {
  vi.stubGlobal('Worker', FakeWorker)
  const { running, worker } = start()
  running.cancel()
  expect(worker.terminated).toBe(true)
})
