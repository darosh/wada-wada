// A composite whose node nothing in the code holds, as `connect` goes to what is inside it: its
// parameters are still shown after the browser has collected garbage.
import { expect, test } from 'vite-plus/test'
import { createSandbox } from '../../src/index.ts'

const code = `
const ctx = new AudioContext()
class Wobble extends ConstantSourceNode {
  #out
  constructor(context, { rate = 5 } = {}) {
    super(context)
    const out = new GainNode(context, { gain: 1 })
    this.#out = out
    this.rate = new OscillatorNode(context, { frequency: rate }).frequency
  }
  connect(...args) { this.#out.connect(...args); return args[0] }
}
;(() => new Wobble(ctx).connect(ctx.destination))()
// garbage, so that the browser collects what nothing holds
let junk
setInterval(() => {
  for (let i = 0; i < 50; i++) junk = new Array(100_000).fill(i)
}, 5)
`

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Gives the code time to make garbage, and the browser to collect it. */
const collect = () => sleep(4000)

test('the parameters of a composite stay when nothing else holds its node', async () => {
  const sandbox = createSandbox(code)
  const { graph, errors } = await sandbox.run()
  expect(errors).toEqual([])
  const id = graph.nodes.find((n) => n.type === 'Wobble')!.id
  expect(Object.keys((await sandbox.live()).nodes[id]!.params)).toContain('rate')
  await collect()
  expect(Object.keys((await sandbox.live()).nodes[id]!.params)).toContain('rate')
  sandbox.dispose()
})

const orphan = `
const ctx = new AudioContext()
// a node that nothing refers to and nothing connects: only the page's own record of it is left
try {
  new GainNode(ctx, { gain: 0.3 })
} catch {}
let junk
setInterval(() => {
  for (let i = 0; i < 50; i++) junk = new Array(100_000).fill(i)
}, 5)
`

test('a node of the code that nothing refers to any more still shows its values', async () => {
  const sandbox = createSandbox(orphan)
  const { graph, errors } = await sandbox.run()
  expect(errors).toEqual([])
  const id = graph.nodes.find((n) => n.type === 'GainNode')!.id
  const gain = async () => (await sandbox.live()).nodes[id]?.params.gain?.value
  expect(await gain()).toBeCloseTo(0.3)
  await collect()
  expect(await gain()).toBeCloseTo(0.3)
  sandbox.dispose()
})
