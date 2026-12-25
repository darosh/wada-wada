// A click on a module opens its GUI in a window of the page, and the frame lies over its body.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import WamLayer from '../../src/WamLayer.svelte'
import { forgetPlaces } from '../../src/panel-places.svelte.ts'
import { Session } from '../../src/session.svelte.ts'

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
  async createGui() {
    const div = document.createElement('div')
    div.style.cssText = 'width:240px;height:140px;background:#fa0'
    div.addEventListener('pointerdown', () =>
      this.audioNode.setParameterValues({ gain: { id: 'gain', value: 0.9, normalized: false } }))
    return div
  }
  destroyGui() {
    this.audioNode.setParameterValues({ gain: { id: 'gain', value: 0.123, normalized: false } })
  }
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

const PLAIN = `const ctx = new AudioContext()\nconst g = new GainNode(ctx)\ng.connect(ctx.destination)\n`

let session: Session
let layer: object | undefined
afterEach(() => {
  if (layer) void unmount(layer)
  layer = undefined
  session.dispose()
  forgetPlaces()
})

const frame = () => document.querySelector<HTMLIFrameElement>('iframe[title="wada-wada sandbox"]')!
const windowEl = () => document.querySelector<HTMLElement>('[data-wam-window]')
const slot = () => document.querySelector<HTMLElement>('[data-wam-slot]')!
const near = (a: DOMRect, b: DOMRect) =>
  (['left', 'top', 'width', 'height'] as const).every((k) => Math.abs(a[k] - b[k]) < 2)

async function started(code: string) {
  session = new Session()
  void session.run(code)
  await vi.waitFor(() => expect(session.ready).toBe(true), { timeout: 15000 })
  layer = mount(WamLayer, { target: document.body, props: { session } })
  return (
    session.graph.nodes.find((n) => n.bases?.includes('WamNode'))?.id ?? session.graph.nodes[0]!.id
  )
}

test('a click on a module opens its window, and the frame lies over the body of it', async () => {
  const id = await started(MODULE)
  session.openGuiOf(id)
  await vi.waitFor(() => expect(windowEl()).not.toBeNull())
  await vi.waitFor(() =>
    expect(near(frame().getBoundingClientRect(), slot().getBoundingClientRect())).toBe(true),
  )
  expect(slot().getBoundingClientRect().width).toBeGreaterThanOrEqual(240)
  expect(slot().getBoundingClientRect().height).toBeGreaterThanOrEqual(140)
}, 40_000)

test('the frame follows the window when it is dragged, and a press in it reaches the module', async () => {
  const id = await started(MODULE)
  session.wanted = () => [{ node: id }] as never
  session.openGuiOf(id)
  await vi.waitFor(() =>
    expect(near(frame().getBoundingClientRect(), slot().getBoundingClientRect())).toBe(true),
  )
  const head = windowEl()!.querySelector('header')!
  const { left, top } = head.getBoundingClientRect()
  const move = (type: string, dx: number) =>
    head.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientX: left + 20 + dx,
        clientY: top + 10,
        button: 0,
        pointerId: 1,
      }),
    )
  const before = frame().getBoundingClientRect().left
  move('pointerdown', 0)
  move('pointermove', 80)
  move('pointerup', 80)
  flushSync()
  await vi.waitFor(() => expect(frame().getBoundingClientRect().left - before).toBeCloseTo(80, 0))
  await userEvent.click(frame())
  await vi.waitFor(() => expect(session.live[id]?.params.gain?.value).toBe(0.9), { timeout: 5000 })
}, 40_000)

test('the X closes the window, hides the frame and ends the GUI', async () => {
  const id = await started(MODULE)
  session.wanted = () => [{ node: id }] as never
  session.openGuiOf(id)
  await vi.waitFor(() => expect(windowEl()).not.toBeNull())
  await vi.waitFor(() =>
    expect(near(frame().getBoundingClientRect(), slot().getBoundingClientRect())).toBe(true),
  )
  windowEl()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click()
  await vi.waitFor(() => expect(windowEl()).toBeNull())
  expect(frame().getBoundingClientRect().width).toBe(1)
  await vi.waitFor(() => expect(session.live[id]?.params.gain?.value).toBe(0.123), {
    timeout: 5000,
  })
}, 40_000)

test('a node that is no module opens nothing, and a rerun closes the window', async () => {
  const plain = await started(PLAIN)
  session.openGuiOf(plain)
  expect(windowEl()).toBeNull()
  session.dispose()
  void unmount(layer!)
  const id = await started(MODULE)
  session.openGuiOf(id)
  await vi.waitFor(() => expect(windowEl()).not.toBeNull())
  void session.run(PLAIN)
  await vi.waitFor(() => expect(windowEl()).toBeNull(), { timeout: 15000 })
  expect(frame().getBoundingClientRect().width).toBe(1)
}, 60_000)
