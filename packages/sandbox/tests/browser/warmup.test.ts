// A warm-up run finds the graph of a document without making a sound.
import { describe, expect, test } from 'vite-plus/test'
import { createSandbox, type Snapshot } from '../../src/index.ts'
import { fromClick } from './click.ts'

// doc/ is not in git, so a fresh clone has no examples
const files = import.meta.glob<string>(
  '../../../../doc/initial-branstorming/{example-machine,seq-tone}.js',
  { query: '?raw', import: 'default', eager: true },
)
const example = (name: string) => Object.entries(files).find(([path]) => path.endsWith(name))?.[1]

const warmed = async (source: string) => {
  const sandbox = createSandbox(source, { warmup: true })
  const snapshot = await sandbox.warm()
  sandbox.dispose()
  return snapshot
}
const ids = (s: Snapshot) => s.graph.nodes.map((n) => n.id)

const gains = (s: Snapshot) => s.graph.nodes.filter((n) => n.type === 'GainNode').length
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const SOURCE = `const ctx = new AudioContext()
await ctx.resume()
const osc = new OscillatorNode(ctx)
osc.connect(ctx.destination)
osc.start()
setInterval(() => {
  if (ctx.currentTime > 0.5 && !globalThis.late) {
    globalThis.late = new GainNode(ctx)
    globalThis.late.connect(ctx.destination)
  }
}, 50)
`

test('a warm-up stays silent while its clock moves', async () => {
  const sandbox = createSandbox(SOURCE, { warmup: true })
  // from a real click: without one the browser keeps audio suspended anyway
  const first = await fromClick(() => sandbox.run())
  expect(first.errors).toEqual([])
  expect(gains(first)).toBe(0)
  await sleep(1500)
  const later = await sandbox.snapshot()
  expect(later.contexts.map((c) => c.state)).toEqual(['suspended'])
  expect(later.levels).toEqual([0])
  expect(later.contexts[0]!.time).toBeGreaterThan(1)
  expect(gains(later)).toBe(1)
  // a request to start the audio does nothing either
  await sandbox.resume()
  await sleep(200)
  expect((await sandbox.snapshot()).contexts.map((c) => c.state)).toEqual(['suspended'])
  sandbox.dispose()
})

test('a warm-up calls each instrument once, which no timer would', async () => {
  const snapshot = await warmed(`const ctx = new AudioContext()
/** @instrument @param {number} time @time */
const hit = (time) => {
  const env = new GainNode(ctx)
  env.connect(ctx.destination)
}
`)
  expect(ids(snapshot)).toContain('hit/env')
})

test('an instrument that throws in a warm-up is no error of the document', async () => {
  const snapshot = await warmed(`const ctx = new AudioContext()
/** @instrument */
const broken = () => {
  throw new Error('no')
}
`)
  expect(snapshot.errors).toEqual([])
})

test('code without a context is warm after the quiet time', async () => {
  const from = performance.now()
  const snapshot = await warmed('const x = 1')
  expect(ids(snapshot)).toEqual([])
  expect(performance.now() - from).toBeLessThan(4000)
})

describe.skipIf(!Object.keys(files).length)('examples', () => {
  test('machine: the voices its scheduler makes are there', async () => {
    const found = ids(await warmed(example('example-machine.js')!)).join(' ')
    for (const voice of ['playKick/env', 'playSnare/env', 'playHat/env'])
      expect(found).toContain(voice)
  }, 20_000)

  test('seq-tone: awaiting Tone does not hang', async () => {
    expect((await warmed(example('seq-tone.js')!)).errors).toEqual([])
  }, 20_000)
})

const timed = async (source: string) => {
  const sandbox = createSandbox(source, { warmup: true })
  const progress: { found: number; expected?: number }[] = []
  const from = performance.now()
  const snapshot = await sandbox.warm((_, p) => progress.push(p))
  sandbox.dispose()
  return { snapshot, progress, ms: performance.now() - from }
}

test('is warm as soon as everything the code can make is there', async () => {
  const { progress, ms } = await timed(SOURCE)
  expect(ms).toBeLessThan(2000)
  expect(progress[0]).toEqual({ found: 1, expected: 2 })
  expect(progress.at(-1)).toEqual({ found: 2, expected: 2 })
})

test('waits the quiet time for what never comes', async () => {
  const { progress, ms } = await timed(`const ctx = new AudioContext()
const never = () => new GainNode(ctx)
new OscillatorNode(ctx).connect(ctx.destination)`)
  expect(ms).toBeGreaterThan(2400)
  expect(progress.at(-1)).toEqual({ found: 1, expected: 2 })
})

test('a library may make anything, so there is nothing to expect', async () => {
  const { progress, ms } = await timed(
    `import 'https://cdn.jsdelivr.net/npm/nothing-at-all@0/x.js'`,
  )
  expect(ms).toBeGreaterThan(2400)
  expect(progress[0]).toEqual({ found: 0, expected: undefined })
})
