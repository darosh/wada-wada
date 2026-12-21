import { type Graph, type NodeLive } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView } from '../../src/index.ts'
import { NODE, RING } from '../../src/config.ts'
import { placeOf } from '../../src/ports.ts'
import { edge, node } from '../graph.ts'
import {
  drag,
  drone,
  filtered,
  frames,
  idle,
  keyboard,
  knobs,
  live,
  mount,
  onDisc,
  param,
  pinView,
  pointer,
  turning,
} from './view-helpers.ts'

pinView()

test('the cursor says what a press does, and stays while a button is down', async () => {
  const { element, view, canvas } = await knobs()
  const name = () => element.dataset.cursor
  const over = (at: { x: number; y: number }) => {
    pointer(canvas, 'pointermove', at, { button: 0, buttons: 0 })
    return name()
  }
  const empty = { x: 30, y: 560 }
  expect(over(empty)).toBe('idle')
  expect(element.style.cursor).toContain('url(')
  // a lowpass has no use for its gain: only across
  expect(over(view.locate('filter')!)).toBe('across')
  expect(over(onDisc(view, -0.9, 0))).toBe('move')
  expect(over(onDisc(view, 0, 0.82))).toBe('across')
  expect(over(onDisc(view, 0, -0.82))).toBe('across')
  const port = view.locatePort('filter', 'out:0')!
  const out = view.locatePort('out', 'in:0')!
  expect(over({ x: (port.x + out.x) / 2, y: port.y })).toBe('select')
  pointer(canvas, 'pointerdown', empty)
  expect(name()).toBe('pan')
  pointer(canvas, 'pointerup', empty)
  const right = { button: 2, buttons: 2 }
  pointer(canvas, 'pointerdown', empty, right)
  // the camera is turned from the panel: the right button does nothing
  expect(name()).toBe('idle')
  pointer(canvas, 'pointerup', empty, right)
  const rim = onDisc(view, -0.9, 0)
  pointer(canvas, 'pointerdown', rim)
  pointer(canvas, 'pointermove', { x: rim.x, y: rim.y - 150 })
  await frames(3)
  expect(name()).toBe('move')
  pointer(canvas, 'pointerup', { x: rim.x, y: rim.y - 150 })
  view.destroy()
})

test('a name in the legend is dragged up and down to change its value', async () => {
  const { on, view, show, canvas } = await knobs()
  await show({ selected: ['filter'] })
  const before = view.locate('filter')!
  const entry = view.locateEntry('Q')!
  pointer(canvas, 'pointermove', entry, { button: 0, buttons: 0 })
  expect(canvas.parentElement!.dataset.cursor).toBe('upDown')
  await drag(canvas, entry, [0, -40])
  expect(on.onedit).toHaveBeenCalledOnce()
  const [id, param, value] = on.onedit.mock.calls[0]!
  expect([id, param]).toEqual(['filter', 'Q'])
  expect(value).toBeGreaterThan(1)
  // neither the camera nor the selection took the press
  expect(on.onselect).not.toHaveBeenCalled()
  expect(view.locate('filter')).toEqual(before)
  await drag(canvas, view.locateEntry('type')!, [0, -35])
  expect(on.onprop).toHaveBeenCalledExactlyOnceWith('filter', 'type', 'highpass')
  // a lowpass has no gain to change
  const none = view.locateEntry('gain')!
  pointer(canvas, 'pointermove', none, { button: 0, buttons: 0 })
  expect(canvas.parentElement!.dataset.cursor).toBe('disabled')
  await drag(canvas, none, [0, -40])
  expect(on.onedit).toHaveBeenCalledOnce()
  view.destroy()
})

test('what is under the pointer lights up, and nothing is rebuilt for it', async () => {
  const { view, show, canvas } = await knobs()
  await show()
  const still = { button: 0, buttons: 0 }
  const picture = async (at: { x: number; y: number }) => {
    pointer(canvas, 'pointermove', at, still)
    await frames(3)
    return page.elementLocator(canvas).screenshot({ save: false })
  }
  const empty = { x: 30, y: 560 }
  const builds = view.builds
  const plain = await picture(empty)
  const port = view.locatePort('filter', 'out:0')!
  const out = view.locatePort('out', 'in:0')!
  const link = { x: (port.x + out.x) / 2, y: port.y }
  for (const at of [onDisc(view, -0.9, 0), link, onDisc(view, 0, 0.82)]) {
    expect(await picture(at)).not.toBe(plain)
    expect(await picture(empty)).toBe(plain)
  }
  // gone with the pointer
  await picture(link)
  canvas.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 1, pointerType: 'mouse' }))
  await frames(3)
  expect(await page.elementLocator(canvas).screenshot({ save: false })).toBe(plain)
  expect(view.builds).toBe(builds)
  view.destroy()
})

test('a key is played while it is held, and sliding goes to the next', async () => {
  const element = mount()
  const heard: string[] = []
  const onselect = vi.fn()
  const view = await createView(element, {
    onselect,
    onplay: (node, note) => heard.push(`${node} + ${note}`),
    onrelease: (node, note) => heard.push(`${node} - ${note}`),
  })
  const show = async (playing: boolean) => {
    view.update({ ...idle, graph: keyboard, playing })
    await frames(3)
  }
  await show(true)
  const canvas = element.querySelector('canvas')!
  /** A place of the keyboard, in discs from its middle. */
  const at = (x: number, y: number) => {
    const middle = view.locate('keyboard:keys')!
    const port = view.locatePort('keyboard:keys', 'out:0')!
    // the port may be on either side
    const radius = (Math.abs(port.x - middle.x) * NODE.radius) / (Math.sqrt(3) / 2 + placeOf('out'))
    return { x: middle.x + x * radius, y: middle.y + y * radius }
  }
  pointer(canvas, 'pointermove', at(-0.1, 0.4), { button: 0, buttons: 0 })
  expect(element.dataset.cursor).toBe('play')
  const before = view.locate('keyboard:keys')!
  pointer(canvas, 'pointerdown', at(-0.1, 0.4))
  await frames(3)
  await page.screenshot({ path: '__screenshots__/key.png' })
  pointer(canvas, 'pointermove', at(0.4, 0.4))
  await frames(2)
  pointer(canvas, 'pointerup', at(0.4, 0.4))
  await frames(3)
  const keys = ['+ 65', '- 65', '+ 67', '- 67'].map((k) => `keyboard:keys ${k}`)
  expect(heard).toEqual(keys)
  expect(view.locate('keyboard:keys')).toEqual(before)
  expect(onselect).not.toHaveBeenCalled()
  // and the next click beside it still counts
  await userEvent.click(canvas, { position: { x: 5, y: 590 } })
  expect(onselect).toHaveBeenLastCalledWith(undefined, false)

  // stopping lets a held key go
  pointer(canvas, 'pointerdown', at(-0.1, 0.4))
  await show(false)
  expect(heard.slice(4)).toEqual(['keyboard:keys + 65', 'keyboard:keys - 65'])
  pointer(canvas, 'pointerup', at(-0.1, 0.4))
  // stopped, the keys are for moving and selecting
  pointer(canvas, 'pointermove', at(0, 0.4), { button: 0, buttons: 0 })
  expect(element.dataset.cursor).toBe('move')
  await userEvent.click(canvas, { position: at(0, 0.4) })
  expect(onselect).toHaveBeenLastCalledWith('keyboard:keys', false)
  expect(heard).toHaveLength(6)
  view.destroy()
})

test('a selected keyboard has one outline, also seen from the side', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: keyboard, selected: ['keyboard:keys'] })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/outline.png' })
  const canvas = element.querySelector('canvas')!
  const right = { button: 2, buttons: 2 }
  pointer(canvas, 'pointerdown', { x: 100, y: 500 }, right)
  pointer(canvas, 'pointermove', { x: 220, y: 440 }, right)
  pointer(canvas, 'pointerup', { x: 220, y: 440 }, right)
  view.update({ ...idle, graph: keyboard, selected: ['keyboard:keys'], wireframe: true })
  await frames(10)
  await page.screenshot({ path: '__screenshots__/outline-turned.png' })
  view.destroy()
})

test('connection points hold their cables, head on, turned and as lines', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const canvas = element.querySelector('canvas')!
  view.update({ ...idle, graph: drone })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/ports.png' })
  const right = { button: 2, buttons: 2 }
  pointer(canvas, 'pointerdown', { x: 100, y: 500 }, right)
  pointer(canvas, 'pointermove', { x: 220, y: 440 }, right)
  pointer(canvas, 'pointerup', { x: 220, y: 440 }, right)
  view.update({ ...idle, graph: drone, facingPorts: true })
  await frames(10)
  await page.screenshot({ path: '__screenshots__/ports-side.png' })
  view.update({ ...idle, graph: drone, wireframe: true })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/ports-lines.png' })
  expect(warnings).not.toHaveBeenCalled()
  view.destroy()
})

test('no note hangs, and a turned keyboard plays the key under the pointer', async () => {
  const element = mount()
  const heard: string[] = []
  const view = await createView(element, {
    onselect: vi.fn(),
    onplay: (_, note) => heard.push(`+${note}`),
    onrelease: (_, note) => heard.push(`-${note}`),
  })
  const playing = { ...idle, graph: keyboard, playing: true }
  view.update(playing)
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const middle = () => view.locate('keyboard:keys')!
  const press = async () => {
    heard.length = 0
    // left of the middle, which is the line between F and G
    pointer(canvas, 'pointerdown', { x: middle().x - 5, y: middle().y + 15 })
    await frames(2)
    expect(heard).toEqual(['+65'])
  }
  /** Lets go of what the test still holds. */
  const lift = () => pointer(canvas, 'pointerup', { x: 400, y: 300 })

  // let go outside the canvas
  await press()
  window.dispatchEvent(
    new PointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0 }),
  )
  await frames(2)
  expect(heard).toEqual(['+65', '-65'])

  await press()
  window.dispatchEvent(new Event('blur'))
  expect(heard).toEqual(['+65', '-65'])
  lift()

  await press()
  view.update({ ...playing, document: 1 })
  expect(heard).toEqual(['+65', '-65'])
  lift()
  await frames(3)

  // the keyboard is gone while a key is held
  await press()
  view.update({ ...playing, document: 1, graph: drone })
  expect(heard).toEqual(['+65', '-65'])
  lift()

  view.update(playing)
  await frames(3)
  const right = { button: 2, buttons: 2 }
  pointer(canvas, 'pointerdown', { x: 100, y: 500 }, right)
  pointer(canvas, 'pointermove', { x: 220, y: 440 }, right)
  pointer(canvas, 'pointerup', { x: 220, y: 440 }, right)
  await frames(20)
  // beside the middle, so that where the keys are on the screen matters
  const port = view.locatePort('keyboard:keys', 'out:0')!
  const radius = (Math.abs(port.x - middle().x) * NODE.radius) / (Math.sqrt(3) / 2 + placeOf('out'))
  const beside = { x: middle().x + 0.4 * radius, y: middle().y + 0.4 * radius }
  heard.length = 0
  pointer(canvas, 'pointerdown', beside)
  await frames(2)
  pointer(canvas, 'pointerup', beside)
  expect(heard).toEqual(['+67', '-67'])
  view.destroy()
})

test('a node that becomes of another type does not keep what the old one showed', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const show = (type: string) =>
    view.update({ ...idle, graph: filtered(type), selected: ['filter'] })
  show('GainNode')
  view.live({ filter: { ...live(1), params: { gain: { value: 0.5, default: 1 } } } })
  await frames(3)
  // before anything is known of the new one
  show('BiquadFilterNode')
  await frames(3)
  expect(view.annotations()).toEqual([])
  view.destroy()
})

test('the outline turns around a selected node, and stands under the pointer', async () => {
  RING.speed = turning
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const canvas = element.querySelector('canvas')!
  const picture = async () => {
    await frames(3)
    return page.elementLocator(canvas).screenshot({ save: false })
  }
  view.update({ ...idle, graph: drone })
  await frames(3)
  pointer(canvas, 'pointermove', view.locate('gain')!)
  const hovered = await picture()
  expect(await picture()).toBe(hovered)
  view.update({ ...idle, graph: drone, selected: ['gain'] })
  const first = await picture()
  await frames(7)
  expect(await picture()).not.toBe(first)
  await page.screenshot({ path: '__screenshots__/ring.png' })
  view.destroy()
})

test('types with a sign show it, also as lines', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const graph: Graph = {
    nodes: [
      node('buf', 'AudioBufferSourceNode', 0, 1),
      node('inst', 'Instrument', 1, 1),
      node('clip', 'Clip', 0, 1),
      node('out', 'AudioDestinationNode', 1, 0),
    ],
    edges: [edge('clip', 'inst'), edge('buf', 'out')],
  }
  view.update({ ...idle, graph })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/icons.png' })
  view.update({ ...idle, graph, wireframe: true })
  await frames(3)
  view.destroy()
  expect(warnings).not.toHaveBeenCalled()
})

test('pictures of what plays, with their names', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const onprop = vi.fn()
  const view = await createView(element, { onselect: vi.fn(), onprop })
  const graph: Graph = {
    nodes: [
      node('buf', 'AudioBufferSourceNode', 0, 1),
      node('scope', 'AnalyserNode'),
      node('out', 'AudioDestinationNode', 1, 0),
    ],
    edges: [edge('buf', 'scope'), edge('scope', 'out')],
  }
  const plain = { created: 1, started: 0, ended: 0, params: {}, settings: {} }
  const heard: Record<string, NodeLive> = {
    buf: {
      ...plain,
      settings: { buffer: { data: 'AudioBuffer, 2.00 s' } },
      peaks: Array.from({ length: 48 }, (_, i) => Math.abs(Math.sin(i / 3)) * (1 - i / 60)),
    },
    scope: {
      ...plain,
      settings: {
        fftSize: { value: 2048 },
        smoothingTimeConstant: { value: 0.8 },
        minDecibels: { value: -100 },
        maxDecibels: { value: -30 },
      },
      analysis: {
        wave: Array.from({ length: 128 }, (_, i) => 0.8 * Math.sin(i / 6)),
        spectrum: Array.from({ length: 64 }, (_, i) => Math.exp(-(((i - 20) / 8) ** 2))),
      },
    },
    out: {
      ...plain,
      output: {
        sampleRate: 48_000,
        baseLatency: 256 / 48_000,
        outputLatency: 0.02,
        channels: 2,
        maxChannels: 2,
      },
    },
  }
  const show = async (selected: string) => {
    view.update({ ...idle, graph, selected: [selected] })
    view.live(heard)
    await frames(3)
  }
  await show('out')
  expect(view.annotations()).toEqual([
    '48 kHz',
    '256 samples',
    '20 ms',
    '2 of 2 ch',
    'default device',
  ])
  await page.screenshot({ path: '__screenshots__/output.png' })
  await show('scope')
  expect(view.annotations()).toContain('wave')
  await page.screenshot({ path: '__screenshots__/analyser.png' })
  // a click on the marks on top changes the mode, which no code has
  const { x, y } = view.locate('scope')!
  const left = view.locate('buf')!
  const radius = (x - left.x) * (NODE.radius / Math.sqrt(3))
  await userEvent.click(element.querySelector('canvas')!, {
    position: { x, y: y - 0.82 * radius },
  })
  await frames(3)
  expect(view.annotations()).toContain('spectrum')
  view.live(heard)
  await frames(3)
  expect(view.annotations()).toContain('spectrum')
  await page.screenshot({ path: '__screenshots__/analyser-spectrum.png' })
  expect(onprop).not.toHaveBeenCalled()
  view.destroy()
  expect(warnings).not.toHaveBeenCalled()
})

test('a pan, a constant and a compressor draw their values, and a keyboard has its type on its last cell', async () => {
  const errors = vi.spyOn(console, 'error')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const plain = { created: 1, started: 0, ended: 0, settings: {} }
  const graph: Graph = {
    nodes: [
      node('panner', 'StereoPannerNode'),
      node('const', 'ConstantSourceNode', 0, 1),
      node('comp', 'DynamicsCompressorNode'),
      node('keyboard:keys', 'Keyboard', 0, 1),
      node('out', 'AudioDestinationNode', 1, 0),
    ],
    edges: [
      edge('panner', 'out'),
      edge('const', 'panner'),
      edge('comp', 'out'),
      edge('keyboard:keys', 'comp'),
    ],
  }
  view.update({ ...idle, graph, names: true, types: true, selected: ['comp'] })
  view.live({
    panner: { ...plain, params: { pan: param(-0.4, 0) } },
    const: { ...plain, params: { offset: param(0.5, 1) } },
    comp: {
      ...plain,
      params: {
        threshold: param(-24),
        knee: param(30),
        ratio: param(12),
        attack: param(0.003),
        release: param(0.25),
      },
    },
  })
  await frames(10)
  await page.screenshot({ path: '__screenshots__/pan-const-compressor.png' })
  view.update({ ...idle, graph, names: true, types: true, selected: ['panner'] })
  await frames(10)
  await page.screenshot({ path: '__screenshots__/pan.png' })
  expect(view.annotations()).toContain('pan -0.4')
  expect(errors).not.toHaveBeenCalled()
})

test('a playing slider two cells wide is dragged across, not played as keys', async () => {
  const element = mount()
  const on = { onselect: vi.fn(), onpreview: vi.fn(), onedit: vi.fn(), onplay: vi.fn() }
  const view = await createView(element, on)
  const graph: Graph = {
    nodes: [
      node('width', 'ConstantSourceNode', 0, 1),
      {
        ...node('slider:slider', 'Slider', 0, 1),
        event: { kind: 'slider', min: 0, max: 1, step: 0.01, to: 'width', param: 'offset' },
      },
    ],
    edges: [],
  }
  view.update({ ...idle, graph, playing: true })
  view.live({ width: { ...live(1), params: { offset: param(0.5) } } })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  await drag(canvas, view.locate('slider:slider')!, [50, 0])
  expect(on.onplay).not.toHaveBeenCalled()
  expect(on.onpreview).toHaveBeenCalled()
  expect(on.onedit).toHaveBeenCalledOnce()
  const [id, name, value] = on.onedit.mock.calls[0]!
  expect([id, name]).toEqual(['slider:slider', 'value'])
  expect(value).toBeCloseTo(0.75, 1)
  view.destroy()
})
