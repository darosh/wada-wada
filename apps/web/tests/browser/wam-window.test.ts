// A click on a module opens its GUI in a window of the page, and the frame lies over its body.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import HotkeysPanel from '../../src/HotkeysPanel.svelte'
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
const saved: { node: string; state: any }[] = []
let layer: object | undefined
afterEach(() => {
  if (layer) void unmount(layer)
  layer = undefined
  session.dispose()
  forgetPlaces()
})

const frame = () => document.querySelector<HTMLIFrameElement>('iframe[data-wada-sandbox]')!
const windowEl = () => document.querySelector<HTMLElement>('[data-wam-window]')
const slot = () => document.querySelector<HTMLElement>('[data-wam-slot]')!
const layerOf = (el: Element) => Number(getComputedStyle(el).zIndex)
const near = (a: DOMRect, b: DOMRect) =>
  (['left', 'top', 'width', 'height'] as const).every((k) => Math.abs(a[k] - b[k]) < 2)

async function started(code: string) {
  session = new Session()
  void session.run(code)
  await vi.waitFor(() => expect(session.ready).toBe(true), { timeout: 15000 })
  layer = mount(WamLayer, {
    target: document.body,
    props: {
      session,
      onsave: (node: string, state: unknown) => {
        saved.push({ node, state })
        return true
      },
    },
  })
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

test('the frame is one layer above its window, and it follows the window as the others are touched', async () => {
  const id = await started(MODULE)
  session.openGuiOf(id)
  await vi.waitFor(() =>
    expect(near(frame().getBoundingClientRect(), slot().getBoundingClientRect())).toBe(true),
  )
  await vi.waitFor(() => expect(layerOf(frame())).toBe(layerOf(windowEl()!) + 1))
  // another panel, opened later, is over the window and over its frame
  const other = mount(HotkeysPanel, { target: document.body, props: { onclose() {} } })
  try {
    await vi.waitFor(() =>
      expect(layerOf(document.querySelector('[data-hotkeys]')!)).toBeGreaterThan(layerOf(frame())),
    )
    // and it stays there: the window does not take the top again by itself
    await new Promise((r) => setTimeout(r, 300))
    expect(layerOf(document.querySelector('[data-hotkeys]')!)).toBeGreaterThan(layerOf(frame()))
    // a click on the module again brings the window, and so its frame, over it
    session.openGuiOf(id)
    await vi.waitFor(() =>
      expect(layerOf(frame())).toBeGreaterThan(layerOf(document.querySelector('[data-hotkeys]')!)),
    )
    expect(layerOf(frame())).toBeLessThan(40)
  } finally {
    void unmount(other)
  }
}, 40_000)

test('nothing plays, no window: a click on a module opens none', async () => {
  session = new Session()
  await session.warmup(MODULE)
  layer = mount(WamLayer, {
    target: document.body,
    props: {
      session,
      onsave: (node: string, state: unknown) => {
        saved.push({ node, state })
        return true
      },
    },
  })
  const id = session.graph.nodes.find((n) => n.bases?.includes('WamNode'))?.id
  expect(id).toBeDefined()
  session.openGuiOf(id!)
  await new Promise((r) => setTimeout(r, 200))
  expect(windowEl()).toBeNull()
  expect(document.body.textContent).not.toContain('run the code')
}, 40_000)

test('a module that has no GUI has its parameters as the window, with no buttons for parts, nor a message', async () => {
  const id = await started(
    MODULE.replace('async createGui() {', 'async createGui() { return undefined\n'),
  )
  session.openGuiOf(id)
  await vi.waitFor(() => expect(document.querySelector('[data-wam-slot]')).not.toBeNull())
  expect(session.guiNone).toBe(false)
  expect(session.guiParts).toBeUndefined()
  expect(document.querySelector('[data-wam-bar]')).not.toBeNull()
  expect(document.body.textContent).not.toContain('No GUI')
  expect(document.body.textContent).not.toContain('undefined')
}, 40_000)

test('Save gives the state of the module as it is now, to be written in the code', async () => {
  const id = await started(MODULE)
  session.openGuiOf(id)
  await vi.waitFor(() => expect(document.querySelector('[data-wam-bar]')).not.toBeNull())
  await session.setParam(id, 'gain', 0.31)
  saved.length = 0
  ;(document.querySelector('[data-action="save-state"]') as HTMLElement).click()
  await vi.waitFor(() => expect(saved).toHaveLength(1))
  expect(saved[0]!.node).toBe(id)
  expect(saved[0]!.state.parameterValues.gain.value).toBeCloseTo(0.31, 2)
  await vi.waitFor(() => expect(document.body.textContent).toContain('saved in the code'))
}, 40_000)

const info = () => document.querySelector<HTMLElement>('[data-wam-info]')

test('the information of a module is shown in the place of its GUI, and the GUI comes back', async () => {
  const id = await started(MODULE)
  session.openGuiOf(id)
  await vi.waitFor(() => expect(slot()).not.toBeNull())
  expect(info()).toBeNull()
  const before = windowEl()!.getBoundingClientRect().height
  windowEl()!.querySelector<HTMLButtonElement>('[data-action="info"]')!.click()
  await vi.waitFor(() => expect(info()).not.toBeNull())
  const rows = [...info()!.querySelectorAll('tr')].map((r) => r.textContent)
  expect(rows.some((r) => /Vendor\s*t$/.test(r!.trim()))).toBe(true)
  expect(rows.some((r) => /Name\s*Params/.test(r!.trim()))).toBe(true)
  // the GUI is not shown with it, nor the buttons for its parts, and the button is on
  expect(slot()).toBeNull()
  // the switch of the parts stays, to leave the table by
  expect(windowEl()!.querySelector('[data-part="params"]')).not.toBeNull()
  expect(windowEl()!.querySelector('[data-action="info"]')!.getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(windowEl()!.getBoundingClientRect().height).toBeGreaterThan(100)
  // it is the same for the next module, and after the window is closed
  session.closeGui()
  session.openGuiOf(id)
  await vi.waitFor(() => expect(info()).not.toBeNull())
  windowEl()!.querySelector<HTMLButtonElement>('[data-action="info"]')!.click()
  await vi.waitFor(() => expect(info()).toBeNull())
  await vi.waitFor(() => expect(slot()).not.toBeNull())
  await vi.waitFor(() =>
    expect(Math.abs(windowEl()!.getBoundingClientRect().height - before)).toBeLessThan(20),
  )
}, 40_000)
