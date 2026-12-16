// A frame that took a tap is kept and cleared for the next run: a new one would need
// another tap. `keep` asks for that without a tap.
import { afterEach, expect, test } from 'vite-plus/test'
import { createSandbox, type Sandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'
import { fixture } from '../fixtures.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const frames = () => [
  ...document.querySelectorAll<HTMLIFrameElement>('iframe[title="wada-wada sandbox"]'),
]

let open: Sandbox[] = []
afterEach(() => {
  for (const sandbox of open) sandbox.dispose()
  open = []
})
const run = async (source: string) => {
  const sandbox = createSandbox(source, { keep: true })
  open.push(sandbox)
  const snapshot = await fromClick(() => sandbox.run())
  return { sandbox, ...snapshot }
}

const FIRST = `const ctx = new AudioContext()
const a = new GainNode(ctx)
a.connect(ctx.destination)
const osc = new OscillatorNode(ctx)
osc.connect(a)
osc.start()
setInterval(() => { throw new Error('left over from the first run') }, 100)
setTimeout(() => new DelayNode(ctx).connect(ctx.destination), 300)
`
const SECOND = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx)
osc.connect(ctx.destination)
osc.start()
`

test('the next run gets the same frame, with nothing left of the run before', async () => {
  const first = await run(FIRST)
  const [frame] = frames()
  first.sandbox.dispose()
  const second = await run(SECOND)
  expect(frames()).toHaveLength(1)
  expect(frames()[0]).toBe(frame)
  await sleep(600)
  const later = await second.sandbox.live()
  expect(later.errors).toEqual([])
  expect(later.contexts.map((c) => c.state)).toEqual(['running'])
  const { graph } = await second.sandbox.snapshot()
  expect(graph.nodes.map((n) => n.type).toSorted()).toEqual([
    'AudioDestinationNode',
    'OscillatorNode',
  ])
  expect(graph.edges).toHaveLength(1)
  expect(Object.keys(later.nodes)).toHaveLength(2)
})

test('a disposed sandbox does not reach the frame it gave up', async () => {
  const first = await run(FIRST)
  first.sandbox.dispose()
  await run(SECOND)
  await expect(first.sandbox.live()).rejects.toThrow('disposed')
})

for (const name of ['helper-worklet', 'lib-tone', 'lib-tone-instruments', 'seq-two-patterns']) {
  test(`${name} runs the same a second time in one frame`, async () => {
    const first = await run(fixture(name))
    await sleep(1500)
    const one = await first.sandbox.snapshot()
    first.sandbox.dispose()
    const second = await run(fixture(name))
    await sleep(1500)
    const two = await second.sandbox.snapshot()
    expect(two.errors).toEqual(one.errors)
    expect(two.graph.nodes.map((n) => n.id).toSorted()).toEqual(
      one.graph.nodes.map((n) => n.id).toSorted(),
    )
    expect(two.levels.some((level) => level > 0)).toBe(one.levels.some((level) => level > 0))
  })
}

test('code that imports the runtime runs in a frame that ran code without it', async () => {
  const first = await run(SECOND)
  first.sandbox.dispose()
  const second = await run(fixture('seq-two-patterns'))
  expect(second.errors).toEqual([])
  expect(second.graph.nodes.length).toBeGreaterThan(2)
})

test('a warm-up has a frame of its own, and leaves the kept one', async () => {
  const first = await run(SECOND)
  const [frame] = frames()
  first.sandbox.dispose()
  const warm = createSandbox(SECOND, { warmup: true, keep: true })
  await warm.warm()
  warm.dispose()
  await run(SECOND)
  expect(frames()).toEqual([frame])
})
