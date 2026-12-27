// The GUI of a module is made in the frame, where its node is, when it is asked for.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { createSandbox, frameStyleOf } from '../../src/index.ts'
import { fromClick } from './click.ts'

const SDK = 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

/**
 * A module with one parameter, `gain`, and a GUI of `gui` (the body of `createGui`), which
 * makes `gain` 0.123 when it is destroyed, for the test to see it.
 */
const module_ = (
  gui: string,
) => `import { WebAudioModule, WamNode, initializeWamHost } from '${SDK}'
const ctx = new AudioContext()
const [groupId] = await initializeWamHost(ctx)
class GuiNode extends WamNode {
  static async addModules(context, id) {
    await super.addModules(context, id)
    await context.audioWorklet.addModule('proc.js')
  }
}
class Module extends WebAudioModule {
  _descriptor = { ...this._descriptor, identifier: 't.gui', name: 'Gui', vendor: 't' }
  async createAudioNode() {
    await GuiNode.addModules(this.audioContext, this.moduleId)
    const node = new GuiNode(this, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] })
    await node._initialize()
    return node
  }
  ${gui}
}
const wam = await Module.createInstance(groupId, ctx)
wam.audioNode.connect(ctx.destination)
/// proc.js
const moduleId = 't.gui'
const { WamProcessor, WamParameterInfo } = globalThis.webAudioModules.getModuleScope(moduleId)
class P extends WamProcessor {
  _generateWamParameterInfo() {
    return { gain: new WamParameterInfo('gain', { defaultValue: 0.5, minValue: 0, maxValue: 1 }) }
  }
  _process() {
    return true
  }
}
registerProcessor(moduleId, P)
`

const WITH_GUI = module_(`async createGui() {
    const div = document.createElement('div')
    div.style.cssText = 'width:200px;height:120px'
    // the GUI reaches its node
    setTimeout(() => this.audioNode.setParameterValues({ gain: { id: 'gain', value: 0.77, normalized: false } }), 50)
    return div
  }
  destroyGui() {
    this.audioNode.setParameterValues({ gain: { id: 'gain', value: 0.123, normalized: false } })
  }`)

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

async function start(code: string, keep = false) {
  sandbox = createSandbox(code, { keep })
  await fromClick(() => sandbox!.run())
  let id = ''
  await vi.waitFor(
    async () => {
      const { graph } = await sandbox!.snapshot()
      id = graph.nodes.find((n) => n.bases?.includes('WamNode'))?.id ?? ''
      expect(id).not.toBe('')
      await sandbox!.live([])
      const { graph: now } = await sandbox!.snapshot()
      expect(Object.keys(now.nodes.find((n) => n.id === id)!.params)).toContain('gain')
    },
    { timeout: 10000 },
  )
  return id
}
const gain = async (id: string) => (await sandbox!.live([])).nodes[id]?.params.gain?.value
const gui = async () => (await sandbox!.live([])).gui

test('a GUI is made when asked for, and its size is told', async () => {
  const id = await start(WITH_GUI)
  expect(await gui()).toBeUndefined()
  expect(await sandbox!.gui(id, true)).toBeUndefined()
  await vi.waitFor(async () => expect(await gui()).toMatchObject({ width: 200, height: 120 }))
  await vi.waitFor(async () => expect(await gain(id)).toBe(0.77))
})

test('closing it destroys it, and nothing of it is left', async () => {
  const id = await start(WITH_GUI)
  await sandbox!.gui(id, true)
  await vi.waitFor(async () => expect(await gain(id)).toBe(0.77))
  expect(await sandbox!.gui(id, false)).toBeUndefined()
  await vi.waitFor(async () => expect(await gain(id)).toBe(0.123))
  expect(await gui()).toBeUndefined()
})

test('a module whose createGui gives nothing, has none, or fails to make it, has its parameters as the window, alone', async () => {
  for (const body of [
    'async createGui() {}',
    'createGui = undefined',
    `async createGui() { throw new Error('boom') }`,
  ]) {
    const id = await start(module_(body))
    expect(await sandbox!.gui(id, true)).toBeUndefined()
    await vi.waitFor(async () => expect((await gui())?.width).toBe(560))
    expect((await gui())!.parts).toBeUndefined()
    sandbox!.dispose()
  }
})

test('a module that never answers is given up after three seconds, and its parameters are shown', async () => {
  const id = await start(module_('createGui() { return new Promise(() => {}) }'))
  const asked = performance.now()
  expect(await sandbox!.gui(id, true)).toBeUndefined()
  expect(performance.now() - asked).toBeGreaterThan(2900)
  expect((await gui())?.width).toBe(560)
}, 20000)

test('a new run in the same frame does not have the GUI of the one before', async () => {
  const id = await start(WITH_GUI, true)
  await sandbox!.gui(id, true)
  await vi.waitFor(async () => expect(await gui()).toBeDefined())
  const [frame] = document.querySelectorAll('iframe[data-wada-sandbox]')
  sandbox!.dispose()
  sandbox = createSandbox('const ctx = new AudioContext()\n', { keep: true })
  await fromClick(() => sandbox!.run())
  // the same page, cleared
  expect(document.querySelectorAll('iframe[data-wada-sandbox]')[0]).toBe(frame)
  expect(await gui()).toBeUndefined()
})

// ---- the frame over a place of the page

const frameOf = () => document.querySelector<HTMLIFrameElement>('iframe[data-wada-sandbox]')!
const RECT = { x: 100, y: 80, width: 200, height: 120 }

test('the frame is over a place, and hidden again when there is none', async () => {
  await start(WITH_GUI)
  const hidden = frameOf().style.cssText
  sandbox!.place(RECT)
  const r = frameOf().getBoundingClientRect()
  expect([r.left, r.top, r.width, r.height]).toEqual([100, 80, 200, 120])
  expect(getComputedStyle(frameOf()).opacity).toBe('1')
  expect(getComputedStyle(frameOf()).pointerEvents).not.toBe('none')
  sandbox!.place(undefined)
  expect(frameOf().style.cssText).toBe(hidden)
})

test('a frame that is placed is hidden when the sandbox ends, and kept for the next one', async () => {
  await start(WITH_GUI, true)
  const hidden = frameOf().style.cssText
  sandbox!.place(RECT)
  sandbox!.dispose()
  expect(frameOf().style.cssText).toBe(hidden)
})

test('a press on the frame is a press on the GUI', async () => {
  const id = await start(
    module_(`async createGui() {
    const div = document.createElement('div')
    div.style.cssText = 'width:200px;height:120px;background:#fa0'
    div.addEventListener('pointerdown', () =>
      this.audioNode.setParameterValues({ gain: { id: 'gain', value: 0.9, normalized: false } }))
    return div
  }`),
  )
  await sandbox!.gui(id, true)
  await vi.waitFor(async () => expect(await gui()).toBeDefined())
  sandbox!.place(RECT)
  await userEvent.click(frameOf())
  await vi.waitFor(async () => expect(await gain(id)).toBe(0.9))
})

test('the button of a blocked audio keeps the frame, and the place waits for the tap', () => {
  const place = { x: 1, y: 2, width: 3, height: 4 }
  expect(frameStyleOf(place, false)).toContain('left:1px')
  expect(frameStyleOf(place, true)).toContain('left:50%')
  expect(frameStyleOf(undefined, false)).toContain('opacity:0')
  expect(frameStyleOf(place, false)).not.toContain('opacity:0')
})

test('the frame over a GUI is of a dark page, as the one it is in, and so is transparent', () => {
  expect(frameStyleOf({ x: 1, y: 2, width: 3, height: 4 }, false)).toContain('color-scheme:dark')
})

test('a module with parameters has them as a panel, which is one part of its window and its own GUI the other: they are radio buttons', async () => {
  const id = await start(WITH_GUI)
  await sandbox!.gui(id, true)
  await vi.waitFor(async () => expect((await gui())?.parts).toHaveLength(2))
  const first = (await gui())!
  expect(first.parts!.map((p) => [p.id, p.on])).toEqual([
    ['params', false],
    ['editor', true],
  ])
  expect(first.exclusive).toBe(true)
  // its own GUI is as big as it makes it
  expect([first.width, first.height]).toEqual([200, 120])
  await sandbox!.guiPart('params', true)
  await vi.waitFor(async () =>
    expect((await gui())!.parts!.map((p) => p.on)).toEqual([true, false]),
  )
  expect((await gui())!.width).toBe(560)
  // choosing the one that is shown again shows it still
  await sandbox!.guiPart('params', true)
  expect((await gui())!.parts!.map((p) => p.on)).toEqual([true, false])
  await sandbox!.guiPart('editor', true)
  await vi.waitFor(async () =>
    expect((await gui())!.parts!.map((p) => p.on)).toEqual([false, true]),
  )
})

test('a module that has parameters and no GUI is shown as a panel alone: it has no buttons for parts', async () => {
  const id = await start(module_(''))
  await sandbox!.gui(id, true)
  await vi.waitFor(async () => expect((await gui())?.width).toBe(560))
  expect((await gui())!.parts).toBeUndefined()
})
