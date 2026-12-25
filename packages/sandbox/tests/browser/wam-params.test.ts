// The parameters of a Web Audio Module: not AudioParams, so the frame asks the node for them.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createSandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'

const SDK = 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

/** A module of three parameters, made in the code. `hang` makes its node never answer. */
const module_ = (
  hang = false,
) => `import { WebAudioModule, WamNode, initializeWamHost } from '${SDK}'
const ctx = new AudioContext()
const [groupId] = await initializeWamHost(ctx)
class ParamsNode extends WamNode {
  static async addModules(context, id) {
    await super.addModules(context, id)
    await context.audioWorklet.addModule('proc.js')
  }
  ${hang ? 'getParameterInfo() { return new Promise(() => {}) }' : ''}
}
class Module extends WebAudioModule {
  _descriptor = { ...this._descriptor, identifier: 't.params', name: 'Params', vendor: 't' }
  async createAudioNode() {
    await ParamsNode.addModules(this.audioContext, this.moduleId)
    const node = new ParamsNode(this, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] })
    await node._initialize()
    return node
  }
}
const wam = await Module.createInstance(groupId, ctx)
wam.audioNode.connect(ctx.destination)
/// proc.js
const moduleId = 't.params'
const { WamProcessor, WamParameterInfo } = globalThis.webAudioModules.getModuleScope(moduleId)
class P extends WamProcessor {
  _generateWamParameterInfo() {
    return {
      gain: new WamParameterInfo('gain', { label: 'Gain', defaultValue: 0.5, minValue: 0, maxValue: 1 }),
      mode: new WamParameterInfo('mode', { type: 'choice', choices: ['a', 'b', 'c'] }),
      'weird id.1': new WamParameterInfo('weird id.1', { defaultValue: 2, minValue: 0, maxValue: 10 }),
    }
  }
  _process() {
    return true
  }
}
registerProcessor(moduleId, P)
`

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

/** The live params of the node that has a class chain with WamNode, once they are there. */
async function wamParams() {
  const { graph } = await sandbox!.snapshot()
  const id = graph.nodes.find((n) => n.bases?.includes('WamNode'))!.id
  return (await sandbox!.live([])).nodes[id]?.params ?? {}
}

test('the parameters of a module are in the params of its node, with their ranges', async () => {
  sandbox = createSandbox(module_())
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () =>
      expect(Object.keys(await wamParams()).toSorted()).toEqual(['gain', 'mode', 'weird id.1']),
    {
      timeout: 8000,
    },
  )
  const { graph } = await sandbox.snapshot()
  expect(
    Object.keys(graph.nodes.find((n) => n.bases?.includes('WamNode'))!.params).toSorted(),
  ).toEqual(['gain', 'mode', 'weird id.1'])
  const params = await wamParams()
  expect(params.gain).toEqual({ value: 0.5, default: 0.5, min: 0, max: 1, type: 'float' })
  // what a parameter says of its values: here, that they are the names of a choice
  expect(params.mode).toEqual({
    value: 0,
    default: 0,
    min: 0,
    max: 2,
    type: 'choice',
    choices: ['a', 'b', 'c'],
  })
  expect(params['weird id.1']).toEqual({ value: 2, default: 2, min: 0, max: 10, type: 'float' })
})

test('a node that never answers for its parameters has none, and live is not held up', async () => {
  sandbox = createSandbox(module_(true))
  await fromClick(() => sandbox!.run())
  const started = performance.now()
  expect(await wamParams()).toEqual({})
  expect(performance.now() - started).toBeLessThan(500)
})

test('a parameter that is set is held to its range, and is what the node says next', async () => {
  sandbox = createSandbox(module_())
  await fromClick(() => sandbox!.run())
  await vi.waitFor(async () => expect(Object.keys(await wamParams())).toContain('gain'), {
    timeout: 8000,
  })
  const { graph } = await sandbox.snapshot()
  const id = graph.nodes.find((n) => n.bases?.includes('WamNode'))!.id
  await sandbox.setParam(id, 'gain', 0.9)
  await vi.waitFor(async () => expect((await wamParams()).gain?.value).toBe(0.9))
  await sandbox.setParam(id, 'gain', 7)
  await vi.waitFor(async () => expect((await wamParams()).gain?.value).toBe(1))
})

test('a choice is set by a whole number, whatever the value that comes', async () => {
  sandbox = createSandbox(module_())
  await fromClick(() => sandbox!.run())
  await vi.waitFor(async () => expect(Object.keys(await wamParams())).toContain('mode'), {
    timeout: 8000,
  })
  const { graph } = await sandbox.snapshot()
  const id = graph.nodes.find((n) => n.bases?.includes('WamNode'))!.id
  await sandbox.setParam(id, 'mode', 1.4)
  await vi.waitFor(async () => expect((await wamParams()).mode?.value).toBe(1))
  await sandbox.setParam(id, 'mode', 1.6)
  await vi.waitFor(async () => expect((await wamParams()).mode?.value).toBe(2))
})
