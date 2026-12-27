// A parameter of a module is set from the app, live: the text is not touched.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { lockedValues } from '../../src/locked-values.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const SDK = 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

/** A module of three parameters, made in the code. */
const MODULE = `import { WebAudioModule, WamNode, initializeWamHost } from '${SDK}'
const ctx = new AudioContext()
const [groupId] = await initializeWamHost(ctx)
class ParamsNode extends WamNode {
  static async addModules(context, id) {
    await super.addModules(context, id)
    await context.audioWorklet.addModule('proc.js')
  }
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

let session: Session
afterEach(() => session.dispose())

test('a slider of a module parameter moves the sound, and the document stays as it is', async () => {
  session = new Session()
  const workspace = new Workspace(session, MODULE)
  void session.run(MODULE)
  await vi.waitFor(() => expect(session.ready).toBe(true), { timeout: 90_000 })
  const id = session.graph.nodes.find((n) => n.bases?.includes('WamNode'))!.id
  session.wanted = () => [{ node: id }] as never
  await vi.waitFor(() => expect(session.live[id]?.params.gain?.value).toBe(0.5), { timeout: 15000 })
  // 3D takes a parameter of a module as one that can be changed
  const editor = { document: workspace.code } as never
  expect(lockedValues(session, editor)[id]).toEqual([])
  expect(workspace.apply({ type: 'setParam', node: id, param: 'gain', value: 0.9 })).toBe(true)
  await vi.waitFor(() => expect(session.live[id]?.params.gain?.value).toBe(0.9), { timeout: 4000 })
  expect(workspace.code).toBe(MODULE)
  expect(workspace.refused).toBe('')
  expect(workspace.history).toEqual([])
}, 150_000)
