// The class chain of a node: what a class of the code extends, down to the browser's class.
import { afterEach, expect, test } from 'vite-plus/test'
import { createSandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'

const CODE = `const ctx = new AudioContext()
await ctx.audioWorklet.addModule('proc.js')
class Worker extends AudioWorkletNode {}
class Tremolo extends GainNode {}
class Deep extends Tremolo {}
const w = new Worker(ctx, 'proc')
const t = new Tremolo(ctx)
const d = new Deep(ctx)
const g = new GainNode(ctx)
for (const node of [w, t, d, g]) node.connect(ctx.destination)
/// proc.js
registerProcessor('proc', class extends AudioWorkletProcessor { process() { return true } })
`

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

test('a class of the code has the chain of its classes, a browser class has none', async () => {
  sandbox = createSandbox(CODE)
  await fromClick(() => sandbox!.run())
  const { graph } = await sandbox.snapshot()
  const bases = (type: string) => graph.nodes.find((n) => n.type === type)?.bases
  expect(bases('Worker')).toEqual(['Worker', 'AudioWorkletNode'])
  expect(bases('Tremolo')).toEqual(['Tremolo', 'GainNode'])
  expect(bases('Deep')).toEqual(['Deep', 'Tremolo', 'GainNode'])
  expect(graph.nodes.find((n) => n.type === 'GainNode')).not.toHaveProperty('bases')
  expect(graph.nodes.find((n) => n.type === 'AudioDestinationNode')).not.toHaveProperty('bases')
})

test('a node that a call makes later, as createInstance does, is from the line of the call', async () => {
  sandbox = createSandbox(`const ctx = new AudioContext()
const make = AudioContext.prototype.createGain.call.bind(AudioContext.prototype.createGain)
const host = { createInstance: (c) => Promise.resolve(c).then(make) }
const made = await host.createInstance(ctx)
made.connect(ctx.destination)
`)
  await fromClick(() => sandbox!.run())
  const { graph } = await sandbox.snapshot()
  const gain = graph.nodes.find((n) => n.type === 'GainNode')!
  expect(gain.source).toBeDefined()
})
