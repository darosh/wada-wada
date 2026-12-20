import { type Graph } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView } from '../../src/index.ts'
import { ARCS } from '../../src/config.ts'
import { edge, node } from '../graph.ts'
import {
  alone,
  drag,
  filterLive,
  filtered,
  frames,
  idle,
  keyboard,
  knobs,
  later,
  live,
  mount,
  onDisc,
  pinView,
  pointer,
  tiltTo,
} from './view-helpers.ts'

pinView()

test('a filter draws its response once its values are known', async () => {
  const errors = vi.spyOn(console, 'error')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  view.update({ ...idle, graph: filtered('FiltNode') })
  const named = await picture()
  view.update({ ...idle, graph: filtered('BiquadFilterNode') })
  expect(await picture()).toBe(named)
  view.live({ filter: filterLive(200) })
  const drawn = await picture()
  expect(drawn).not.toBe(named)
  view.live({ filter: filterLive(200) })
  expect(await picture()).toBe(drawn)
  view.live({ filter: filterLive(4000) })
  const higher = await picture()
  expect(higher).not.toBe(drawn)
  await page.screenshot({ path: '__screenshots__/filter.png' })
  // the instance was collected: the last curve stays, also through a rebuild
  view.live({ filter: live(2) })
  expect(await picture()).toBe(higher)
  view.update({ ...idle, graph: filtered('BiquadFilterNode'), theme: 'matrix' })
  view.update({ ...idle, graph: filtered('BiquadFilterNode') })
  expect(await picture()).toBe(higher)
  // another document knows nothing of it
  view.update({ ...idle, graph: filtered('BiquadFilterNode'), document: 1 })
  expect(await picture()).toBe(named)
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})

test('a drag across the middle of a filter edits its frequency, and it stays put', async () => {
  const { on, view, canvas } = await knobs()
  const start = view.locate('filter')!
  await drag(canvas, start, [120, 0])
  expect(on.onedit).toHaveBeenCalledOnce()
  const [id, param, value] = on.onedit.mock.calls[0]!
  expect([id, param]).toEqual(['filter', 'frequency'])
  expect(value / (200 * Math.sqrt(1000))).toBeGreaterThan(0.9)
  expect(value / (200 * Math.sqrt(1000))).toBeLessThan(1.1)
  expect(on.onpreview.mock.calls.length).toBeGreaterThan(0)
  expect(view.locate('filter')).toEqual(start)
  expect(on.onselect).not.toHaveBeenCalled()
  // up and down is gain, which a lowpass has no use for
  on.onedit.mockClear()
  await drag(canvas, start, [0, -40])
  expect(on.onedit).not.toHaveBeenCalled()
  // without moving it is a click
  await userEvent.click(canvas, { position: start })
  expect(on.onselect).toHaveBeenLastCalledWith('filter', false)
  view.destroy()
})

test('a locked filter cannot be changed, and looks it', async () => {
  const { element, on, view, show, canvas } = await knobs()
  const picture = () =>
    page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  const open = await picture()
  await show({ locked: { filter: ['frequency', 'Q', 'gain', 'detune', 'type'] } })
  expect(await picture()).not.toBe(open)
  await page.screenshot({ path: '__screenshots__/filter-locked.png' })
  const start = view.locate('filter')!
  await drag(canvas, start, [120, 0])
  expect(on.onedit).not.toHaveBeenCalled()
  expect(on.onpreview).not.toHaveBeenCalled()
  expect(view.locate('filter')).toEqual(start)
  view.destroy()
})

test('a filter is still moved by what is around its picture', async () => {
  const { on, view, canvas } = await knobs()
  const start = view.locate('filter')!
  await drag(canvas, { x: start.x, y: start.y - 90 }, [0, -170])
  await frames(20)
  expect(on.onedit).not.toHaveBeenCalled()
  expect(view.locate('filter')!.y).toBeLessThan(start.y - 60)
  view.destroy()
})

test('the ring of a filter changes Q, and a click on the type outside it', async () => {
  const { element, on, view, show, canvas } = await knobs()
  await show({ selected: ['filter'] })
  await drag(canvas, onDisc(view, 0, 0.82), [48, 0])
  expect(on.onedit).toHaveBeenCalledOnce()
  expect(on.onedit.mock.calls[0]!.slice(0, 2)).toEqual(['filter', 'Q'])
  expect(on.onedit.mock.calls[0]![2]).toBeGreaterThan(10)
  const top = onDisc(view, 0, -ARCS.detune.radius)
  pointer(canvas, 'pointerdown', top)
  pointer(canvas, 'pointerup', top)
  await frames(3)
  expect(on.onprop).toHaveBeenLastCalledWith('filter', 'type', 'highpass')
  expect(on.onselect).not.toHaveBeenCalled()
  await frames(3)
  await page.elementLocator(element).screenshot({ path: '__screenshots__/filter-ring.png' })
  view.destroy()
})

test('the type is only outside the disc on a selected filter', async () => {
  const { element, on, view, show, canvas } = await knobs()
  const top = onDisc(view, 0, -ARCS.detune.radius)
  pointer(canvas, 'pointerdown', top)
  pointer(canvas, 'pointerup', top)
  await frames(20)
  expect(on.onprop).not.toHaveBeenCalled()
  await drag(canvas, onDisc(view, 0, -0.82), [30, 0])
  expect(on.onedit).toHaveBeenCalledExactlyOnceWith('filter', 'detune', 300)
  // there it is a node that is moved: begin again
  await show({ document: 1, selected: ['filter'] })
  await page.elementLocator(element).screenshot({ path: '__screenshots__/filter-selected.png' })
  pointer(canvas, 'pointerdown', top)
  pointer(canvas, 'pointerup', top)
  await frames(3)
  expect(on.onprop).toHaveBeenCalledOnce()
  view.destroy()
})

test('a selected filter names its values', async () => {
  const { view, show } = await knobs()
  await show({ selected: ['filter'] })
  expect(view.annotations()).toEqual(['200 Hz', '0 dB', 'lowpass', 'Q 1', '0 ct'])
  await show({ selected: ['filter'], locked: { filter: ['frequency'] } })
  expect(view.annotations()[0]).toBe('200 Hz')
  await show()
  expect(view.annotations()).toEqual([])
  view.destroy()
})

test('a dragged keyboard drops into two cells and stays there', async () => {
  const element = mount()
  const onmove = vi.fn()
  const view = await createView(element, { onselect: vi.fn(), onmove })
  view.update({ ...idle, graph: keyboard, grid: true })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const start = view.locate('keyboard:keys')!
  await drag(canvas, start, [0, -150])
  await vi.waitFor(() => expect(onmove).toHaveBeenCalledOnce())
  const cells = onmove.mock.calls[0]![0] as Record<string, [number, number]>
  const dropped = view.locate('keyboard:keys')!
  expect(dropped.y).toBeLessThan(start.y - 60)
  view.update({ ...idle, graph: keyboard, grid: true, cells })
  await frames(3)
  expect(view.locate('keyboard:keys')).toEqual(dropped)
  // the cell is the left one of the two
  view.update({
    ...idle,
    graph: keyboard,
    document: 1,
    cells: { 'keyboard:keys': [0, 0], 'instrument:hit': [2, 0] },
  })
  await frames(3)
  const [keys, hit] = [view.locate('keyboard:keys')!, view.locate('instrument:hit')!]
  expect(hit.y).toBeCloseTo(keys.y, 0)
  view.update({
    ...idle,
    graph: keyboard,
    document: 2,
    cells: { 'keyboard:keys': [0, 0], 'instrument:hit': [-1, 0] },
  })
  await frames(3)
  const left = view.locate('keyboard:keys')!.x - view.locate('instrument:hit')!.x
  view.update({
    ...idle,
    graph: keyboard,
    document: 3,
    cells: { 'keyboard:keys': [0, 0], 'instrument:hit': [2, 0] },
  })
  await frames(3)
  const right = view.locate('instrument:hit')!.x - view.locate('keyboard:keys')!.x
  // from the middle of the keyboard, both neighbours are a cell and a half away
  expect(left).toBeCloseTo(right, 0)
  view.destroy()
})

test('a keyboard is wide, and either half of it selects it', async () => {
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  view.update({ ...idle, graph: keyboard })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const { x, y } = view.locate('keyboard:keys')!
  // the instrument is a cell and a half from the middle of the keyboard
  const cell = Math.abs(view.locate('instrument:hit')!.x - x) / 1.5
  for (const dx of [-0.6, 0, 0.6]) {
    onselect.mockClear()
    await userEvent.click(canvas, { position: { x: x + dx * cell, y } })
    expect(onselect, `${dx}`).toHaveBeenCalledWith('keyboard:keys', false)
  }
  view.update({ ...idle, graph: keyboard, selected: ['keyboard:keys'] })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/keyboard.png' })
  view.update({ ...idle, graph: keyboard, balls: true })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/keyboard-balls.png' })
  view.destroy()
})

test('wireframe draws the body of a node as lines too, and what a filter shows', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  for (const type of ['GainNode', 'BiquadFilterNode']) {
    view.update({ ...idle, graph: alone(type) })
    if (type === 'BiquadFilterNode') view.live({ solo: filterLive(200) })
    const solid = await picture()
    view.update({ ...idle, graph: alone(type), wireframe: true })
    expect(await picture(), type).not.toBe(solid)
    await page.screenshot({ path: `__screenshots__/wire-${type}.png` })
    view.update({ ...idle, graph: alone(type) })
    expect(await picture(), type).toBe(solid)
  }
  view.destroy()
})

test('a keyboard lies on its floor when the camera tilts, with its ports and links', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: keyboard })
  await frames(3)
  /** On screen, from the middle of the keyboard to its output and to the other node. */
  const reach = () => {
    const middle = view.locate('keyboard:keys')!
    const to = ({ x, y }: { x: number; y: number }) => Math.hypot(x - middle.x, y - middle.y)
    return {
      port: to(view.locatePort('keyboard:keys', 'out:0')!),
      other: to(view.locate('instrument:hit')!),
    }
  }
  const before = reach()
  await tiltTo(element, 60)
  const after = reach()
  // it lies on its floor with its ports and links: along the tilt nothing is shorter
  expect(after.other / before.other).toBeCloseTo(1, 1)
  expect(after.port / before.port).toBeGreaterThan(0.9)
  await page.screenshot({ path: '__screenshots__/keyboard-turned.png' })
  view.update({ ...idle, graph: keyboard, facingPorts: true })
  await frames(3)
  expect(reach().port / before.port).toBeGreaterThan(0.9)
  await page.screenshot({ path: '__screenshots__/keyboard-turned-ports.png' })
  view.destroy()
})

test('far away and turned, for a look: nothing of a node vanishes', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const small: Graph = {
    nodes: [
      node('keyboard:keys', 'Keyboard', 0, 1),
      node('filter', 'BiquadFilterNode'),
      node('delay', 'DelayNode'),
      node('gain'),
      node('out', 'AudioDestinationNode', 1, 0),
    ],
    edges: [edge('filter', 'delay'), edge('delay', 'gain'), edge('gain', 'out')],
  }
  view.update({ ...idle, graph: small })
  view.live({ filter: filterLive(200) })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const middle = { x: 400, y: 300 }
  const away = async (steps: number) => {
    for (let i = 0; i < steps; i++) {
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: 120,
          clientX: middle.x,
          clientY: middle.y,
          bubbles: true,
          cancelable: true,
        }),
      )
      await frames(1)
    }
    await frames(30)
  }
  await away(40)
  await page.screenshot({ path: '__screenshots__/far.png' })
  const right = { button: 2, buttons: 2 }
  pointer(canvas, 'pointerdown', middle, right)
  pointer(canvas, 'pointermove', { x: 520, y: 300 }, right)
  await frames(5)
  pointer(canvas, 'pointerup', { x: 520, y: 300 }, right)
  await frames(30)
  await page.screenshot({ path: '__screenshots__/far-turned.png' })
  view.destroy()
  expect(warnings).not.toHaveBeenCalled()
})

test('Q of a shelf is not used, so its arc changes nothing', async () => {
  const { on, view, canvas } = await knobs()
  view.live({ filter: { ...filterLive(200), settings: { type: { value: 'lowshelf' } } } })
  await frames(3)
  await drag(canvas, onDisc(view, 0, 0.82), [60, 0])
  expect(on.onedit).not.toHaveBeenCalled()
  expect(on.onpreview).not.toHaveBeenCalled()
  view.destroy()
})

test('a drag up on the middle of a gain edits it, and its rim still moves it', async () => {
  const element = mount()
  const on = { onselect: vi.fn(), onpreview: vi.fn(), onedit: vi.fn(), onmove: vi.fn() }
  const view = await createView(element, on)
  view.update({ ...idle, graph: filtered('GainNode') })
  view.live({ filter: { ...live(1), params: { gain: { value: 1, default: 1 } } } })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  await drag(canvas, view.locate('filter')!, [0, -100])
  expect(on.onedit).toHaveBeenCalledExactlyOnceWith('filter', 'gain', 2)
  expect(on.onmove).not.toHaveBeenCalled()
  await drag(canvas, onDisc(view, 0, -0.85), [0, -150])
  await vi.waitFor(() => expect(on.onmove).toHaveBeenCalled())
  expect(on.onedit).toHaveBeenCalledOnce()
  view.destroy()
})

test('the wave of an oscillator drifts while playing, and a click on top changes it', async () => {
  const element = mount()
  const on = { onselect: vi.fn(), onprop: vi.fn() }
  const view = await createView(element, on)
  const graph = filtered('OscillatorNode')
  view.update({ ...idle, graph })
  view.live({
    filter: {
      ...live(1),
      params: { frequency: { value: 440, default: 440 }, detune: { value: 0, default: 0 } },
      settings: { type: { value: 'sine' } },
    },
  })
  const canvas = element.querySelector('canvas')!
  const picture = async () => {
    await frames(3)
    return page.elementLocator(canvas).screenshot({ save: false })
  }
  const still = await picture()
  await later()
  expect(await picture()).toBe(still)
  view.update({ ...idle, graph, playing: true })
  await later()
  expect(await picture()).not.toBe(still)
  view.update({ ...idle, graph })
  await userEvent.click(canvas, { position: onDisc(view, 0, -0.82) })
  expect(on.onprop).toHaveBeenCalledExactlyOnceWith('filter', 'type', 'square')
  expect(on.onselect).not.toHaveBeenCalled()
  await page.screenshot({ path: '__screenshots__/oscillator.png' })
  view.destroy()
})
