import { emptyGraph, withSkeleton, type Graph, type NodeLive } from '@wada-wada/graph'
import { Ticker } from 'pixi.js'
import { beforeEach, expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView, themeNames, type View, type ViewState } from '../../src/index.ts'
import { ARCS, MOTION, NODE, PANEL, RING } from '../../src/config.ts'
import { tiltY } from '../../src/panel.ts'
import { placeOf } from '../../src/ports.ts'
import { edge, node } from '../graph.ts'

const idle: ViewState = {
  graph: emptyGraph(),
  selected: [],
  playing: false,
  errors: 0,
  document: 0,
}

// the HUD writes the frame rate, and the outline of a selected node turns: both are
// pinned, so that two pictures of one state are equal
const turning = RING.speed
beforeEach(() => {
  vi.spyOn(Ticker.prototype, 'FPS', 'get').mockReturnValue(60)
  RING.speed = 0
})

const drone: Graph = {
  nodes: [
    node('osc', 'OscillatorNode', 0, 1),
    node('gain'),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('osc', 'gain'), edge('gain', 'out'), edge('gain', 'gain', 'gain')],
}

const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
}

/** Chooses a tilt of the camera on the panel at the side, and waits for the camera to get there. */
async function tiltTo(element: HTMLElement, degrees: number) {
  const panel = element.querySelector<HTMLElement>('[data-panel]')!
  const { height } = panel.getBoundingClientRect()
  await userEvent.click(panel, {
    position: {
      x: PANEL.wider + PANEL.width / 2,
      y: tiltY(degrees, height / 2),
    },
  })
  await new Promise((done) => setTimeout(done, MOTION.tilt.ms + 200))
}

function mount() {
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  return element
}

test('draws, selects by click, and keeps the scene between equal updates', async () => {
  const errors = vi.spyOn(console, 'error')
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  view.update({ ...idle, graph: emptyGraph() })
  view.update({ ...idle, graph: drone })
  await frames(3)
  const at = view.locate('gain')!
  expect(at.x).toBeGreaterThan(0)
  expect(at.x).toBeLessThan(800)
  expect(view.locate('nobody')).toBeUndefined()
  const canvas = element.querySelector('canvas')!
  await userEvent.click(canvas, { position: at })
  expect(onselect).toHaveBeenLastCalledWith('gain', false)
  await userEvent.click(canvas, { position: { x: 5, y: 590 } })
  expect(onselect).toHaveBeenLastCalledWith(undefined, false)

  // a drag turns the camera and selects nothing
  const taps = onselect.mock.calls.length
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: { x: 100, y: 500 },
    targetPosition: { x: 260, y: 500 },
  })
  await frames(3)
  expect(onselect).toHaveBeenCalledTimes(taps)
  const turned = view.locate('osc')!

  const builds = view.builds
  view.update({ ...idle, graph: structuredClone(drone), selected: ['gain'], playing: true })
  expect(view.builds).toBe(builds)
  // a run empties the graph and fills it again: the camera stays
  view.update({ ...idle, graph: emptyGraph() })
  view.update({ ...idle, graph: drone, selected: ['gain'], playing: true })
  await frames(3)
  expect(view.locate('osc')).toEqual(turned)

  await page.screenshot({ path: '__screenshots__/view.png' })

  // another document is framed head on
  view.update({ ...idle, graph: drone, document: 1 })
  await frames(3)
  expect(view.locate('gain')!.x).toBeCloseTo(at.x, 0)
  expect(view.locate('gain')!.y).toBeCloseTo(at.y, 0)

  view.destroy()
  expect(element.querySelector('canvas')).toBeNull()
  expect(errors).not.toHaveBeenCalled()
  expect(warnings).not.toHaveBeenCalled()
})

/** A destination with `length` nodes in a row before it. */
const chain = (length: number): Graph => {
  const ids = Array.from({ length }, (_, i) => `n${i}`)
  return {
    nodes: [node('out', 'AudioDestinationNode', 1, 0), ...ids.map((id) => node(id))],
    edges: ids.map((id, i) => edge(id, ids[i - 1] ?? 'out')),
  }
}

test('a graph that grows is kept in sight, until the camera is moved', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const inSight = (id: string) => {
    const { x, y } = view.locate(id)!
    return x > 0 && x < 800 && y > 0 && y < 600
  }
  // a run gives the graph in pieces
  view.update({ ...idle, graph: chain(1) })
  await frames(3)
  view.update({ ...idle, graph: chain(12) })
  await frames(3)
  expect(['out', 'n11'].map(inSight)).toEqual([true, true])

  const canvas = element.querySelector('canvas')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: { x: 100, y: 500 },
    targetPosition: { x: 200, y: 500 },
  })
  await frames(3)
  const moved = view.locate('out')!
  view.update({ ...idle, graph: chain(30) })
  await frames(3)
  expect(view.locate('out')!.x).toBeCloseTo(moved.x, 0)
  view.destroy()
})

test('a pinch on a trackpad zooms the view, not the page', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const pinch = new WheelEvent('wheel', {
    ctrlKey: true,
    deltaY: 10,
    bubbles: true,
    cancelable: true,
  })
  element.querySelector('canvas')!.dispatchEvent(pinch)
  expect(pinch.defaultPrevented).toBe(true)
  view.destroy()
})

test('wireframe changes the picture and back, and nodes stay clickable', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  view.update({ ...idle, graph: drone })
  const solid = await picture()
  view.update({ ...idle, graph: drone, wireframe: true })
  expect(await picture()).not.toBe(solid)
  await page.screenshot({ path: '__screenshots__/wireframe.png' })
  await userEvent.click(element.querySelector('canvas')!, { position: view.locate('gain')! })
  expect(onselect).toHaveBeenLastCalledWith('gain', false)
  // a rebuild keeps the mode, and leaving it gives the first picture again
  view.update({ ...idle, graph: emptyGraph(), wireframe: true })
  view.update({ ...idle, graph: drone, wireframe: true })
  view.update({ ...idle, graph: drone })
  // the pointer is still over the node that was clicked, which lights it
  element.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointerleave'))
  expect(await picture()).toBe(solid)
  expect(warnings).not.toHaveBeenCalled()
  view.destroy()
})

/** What a mouse does, in steps, as a drag is followed while it happens. */
function pointer(
  canvas: HTMLCanvasElement,
  type: string,
  { x, y }: { x: number; y: number },
  held?: { button: number; buttons: number },
) {
  const box = canvas.getBoundingClientRect()
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: type === 'pointermove' ? -1 : (held?.button ?? 0),
      buttons: type === 'pointerup' ? 0 : (held?.buttons ?? 1),
      clientX: box.left + x,
      clientY: box.top + y,
    }),
  )
}

test('a click on a link selects it, also in wireframe', async () => {
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  const canvas = () => element.querySelector('canvas')!
  for (const wireframe of [false, true]) {
    view.update({ ...idle, graph: drone, wireframe })
    await frames(3)
    await userEvent.click(canvas(), { position: view.locate('osc>gain')! })
    expect(onselect).toHaveBeenLastCalledWith('osc>gain', false)
  }
  view.destroy()
})

test('a dragged node drops into a cell and stays there', async () => {
  const errors = vi.spyOn(console, 'error')
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  view.update({ ...idle, graph: drone, grid: true })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const start = view.locate('osc')!
  const to = { x: start.x + 30, y: start.y - 170 }
  const builds = view.builds
  pointer(canvas, 'pointerdown', start)
  pointer(canvas, 'pointermove', { x: start.x, y: start.y - 60 })
  await frames(2)
  pointer(canvas, 'pointermove', to)
  await frames(3)
  // it is under the pointer, and a change of the graph waits for the drop
  expect(view.locate('osc')!.x).toBeCloseTo(to.x, 0)
  expect(view.locate('osc')!.y).toBeCloseTo(to.y, 0)
  const more: Graph = { nodes: [...drone.nodes, node('lfo')], edges: drone.edges }
  view.update({ ...idle, graph: more, grid: true })
  expect(view.builds).toBe(builds)
  await page.screenshot({ path: '__screenshots__/dragging.png' })
  pointer(canvas, 'pointerup', to)
  await vi.waitFor(() => expect(view.builds).toBe(builds + 1))
  await frames(3)
  expect(onselect).not.toHaveBeenCalled()
  const dropped = view.locate('osc')!
  expect(Math.hypot(dropped.x - start.x, dropped.y - start.y)).toBeGreaterThan(60)
  // another rebuild leaves it there, and another document forgets it
  view.update({ ...idle, graph: drone })
  expect(view.locate('osc')!.y).toBeCloseTo(dropped.y, 0)
  view.update({ ...idle, graph: drone, document: 1 })
  await frames(3)
  expect(view.locate('osc')!.y).toBeCloseTo(start.y, 0)
  // a press and release without moving is still a click
  await userEvent.click(canvas, { position: view.locate('osc')! })
  expect(onselect).toHaveBeenLastCalledWith('osc', false)
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
  expect(warnings).not.toHaveBeenCalled()
})

test('selected nodes move together, and keep their places to each other', async () => {
  const errors = vi.spyOn(console, 'error')
  const element = mount()
  const onmove = vi.fn()
  const view = await createView(element, { onselect: vi.fn(), onmove })
  const selected = ['osc', 'gain']
  view.update({ ...idle, graph: drone, selected })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  const was = Object.fromEntries(selected.map((id) => [id, view.locate(id)!]))
  const cells = view.cells()
  const start = was.osc!
  const to = { x: start.x + 20, y: start.y - 170 }
  pointer(canvas, 'pointerdown', start)
  pointer(canvas, 'pointermove', { x: start.x, y: start.y - 60 })
  await frames(2)
  pointer(canvas, 'pointermove', to)
  await frames(3)
  // all that are selected went by as much as the one in hand
  for (const id of selected) {
    const at = view.locate(id)!
    expect(at.y - was[id]!.y).toBeCloseTo(to.y - start.y, 0)
  }
  pointer(canvas, 'pointerup', to)
  await vi.waitFor(() => expect(onmove).toHaveBeenCalled())
  const moved = onmove.mock.calls.at(-1)![0] as Record<string, [number, number]>
  const shift = (id: string) => [moved[id]![0] - cells[id]![0], moved[id]![1] - cells[id]![1]]
  expect(shift('osc')).not.toEqual([0, 0])
  expect(shift('gain')).toEqual(shift('osc'))
  // what was not selected stays
  expect(moved.out).toEqual(cells.out)
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})

test('turned to the side, with cables that go around balls', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const ids = Array.from({ length: 9 }, (_, i) => `n${i}`)
  const busy: Graph = {
    nodes: [node('out', 'AudioDestinationNode', 1, 0), ...ids.map((id) => node(id))],
    edges: [
      ...ids.slice(0, 6).map((id) => edge(id, 'out')),
      edge('n6', 'n0'),
      edge('n7', 'n3', 'gain'),
      edge('n6', 'n3', 'gain'),
      edge('n8', 'n1'),
      edge('n0', 'n3'),
      edge('n6', 'n8', 'gain'),
    ],
  }
  view.update({ ...idle, graph: busy, grid: true })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/routes.png' })
  const canvas = element.querySelector('canvas')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: { x: 100, y: 500 },
    targetPosition: { x: 220, y: 440 },
  })
  await frames(10)
  await page.screenshot({ path: '__screenshots__/turned.png' })
  view.destroy()
  expect(warnings).not.toHaveBeenCalled()
})

test('balls are hidden until asked for, and a selected node shows without one', async () => {
  const element = mount()
  const onselect = vi.fn()
  const view = await createView(element, { onselect })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  view.update({ ...idle, graph: drone })
  const plain = await picture()
  view.update({ ...idle, graph: drone, balls: true })
  expect(await picture()).not.toBe(plain)
  view.update({ ...idle, graph: drone, selected: ['gain'] })
  expect(await picture()).not.toBe(plain)
  view.update({ ...idle, graph: drone })
  expect(await picture()).toBe(plain)
  await userEvent.click(element.querySelector('canvas')!, { position: view.locate('gain')! })
  expect(onselect).toHaveBeenLastCalledWith('gain', false)
  view.destroy()
})

test('Run after a warm-up keeps every node in place', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: drone })
  await frames(3)
  const builds = view.builds
  const at = view.locate('osc')
  // the run has only made the destination yet
  const graph = withSkeleton({ nodes: [drone.nodes[2]!], edges: [] }, drone)
  view.update({ ...idle, graph, playing: true })
  await frames(3)
  expect(view.builds).toBe(builds)
  expect(view.locate('osc')).toEqual(at)
  view.destroy()
})

test('ports stay in the plane, or face their peer from the side too', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: drone, facingPorts: true })
  await frames(3)
  await tiltTo(element, 60)
  const [gain, osc, port] = [
    view.locate('gain')!,
    view.locate('osc')!,
    view.locatePort('gain', 'in:0')!,
  ]
  const angle = (p: { x: number; y: number }) => Math.atan2(p.y - gain.y, p.x - gain.x)
  const off = angle(port) - angle(osc)
  expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(0.4)
  await page.screenshot({ path: '__screenshots__/ports-turned.png' })
  // the other way: points fixed in the plane, which only turn
  view.update({ ...idle, graph: drone })
  await frames(3)
  await page.screenshot({ path: '__screenshots__/ports-fixed.png' })
  view.destroy()
})

test('cells have their corners up and down, so a row is level', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: drone, grid: true })
  await frames(3)
  expect(view.locate('osc')!.y).toBeCloseTo(view.locate('out')!.y, 0)
  await page.screenshot({ path: '__screenshots__/pointy.png' })
  view.destroy()
})

async function pixelsOf(png: string) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  return context.getImageData(0, 0, bitmap.width, bitmap.height).data
}

/** How many pixels of two pictures (base64 png) are apart by more than a few levels: the browser does not draw the same pixels every time. */
async function differ(a: string, b: string, tolerance = 12) {
  const [x, y] = [await pixelsOf(a), await pixelsOf(b)]
  let apart = 0
  for (let i = 0; i < x.length; i += 4)
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(x[i + c]! - y[i + c]!))) > tolerance) apart++
  return apart
}

test('each theme gives its own picture, and keeps places, selection and ways of drawing', async () => {
  const errors = vi.spyOn(console, 'error')
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  const shown: ViewState = { ...idle, graph: drone, grid: true, selected: ['gain'] }
  view.update(shown)
  const neon = await picture()
  const at = view.locate('gain')
  const seen = new Set([neon])
  for (const theme of themeNames) {
    view.update({ ...shown, theme })
    seen.add(await picture())
    expect(view.locate('gain')).toEqual(at)
    await page.screenshot({ path: `__screenshots__/theme-${theme}.png` })
  }
  expect(seen.size).toBe(themeNames.length)
  // often, also with balls and as lines
  for (let i = 0; i < 12; i++)
    view.update({
      ...shown,
      theme: themeNames[i % themeNames.length],
      balls: i % 2 > 0,
      wireframe: i % 4 > 1,
    })
  view.update(shown)
  expect(await differ(await picture(), neon)).toBe(0)
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
  expect(warnings).not.toHaveBeenCalled()
})

const live = (created: number, peak?: number): NodeLive => ({
  created,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  signal: peak === undefined ? undefined : { peak, value: 0 },
})

test('a link glows with its source, and goes dark on stop', async () => {
  const warnings = vi.spyOn(console, 'warn')
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const picture = async () => {
    await frames(3)
    return page.elementLocator(element.querySelector('canvas')!).screenshot({ save: false })
  }
  view.update({ ...idle, graph: drone, playing: true })
  const builds = view.builds
  view.live({ osc: live(1, 0) })
  const dark = await picture()
  await page.screenshot({ path: '__screenshots__/glow.png' })
  view.live({ osc: live(1, 1) })
  await vi.waitFor(() => expect(view.glow('osc>gain')).toBeGreaterThan(0.8))
  expect(view.glow('gain>out')).toBe(0)
  expect(await picture()).not.toBe(dark)
  await page.screenshot({ path: '__screenshots__/glow-full.png' })
  // the app keeps the last values after a stop
  view.update({ ...idle, graph: drone, playing: false })
  await vi.waitFor(() => expect(view.glow('osc>gain')).toBeLessThan(0.05), 2000)
  expect(view.builds).toBe(builds)
  // another theme while it glows
  view.update({ ...idle, graph: drone, playing: true, theme: 'matrix' })
  await vi.waitFor(() => expect(view.glow('osc>gain')).toBeGreaterThan(0.8))
  view.destroy()
  expect(warnings).not.toHaveBeenCalled()
})

test('a voice has no meter, so its links flash when one starts', async () => {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: drone, playing: true })
  view.live({ osc: live(1) })
  expect(view.glow('osc>gain')).toBe(0)
  view.live({ osc: live(2) })
  expect(view.glow('osc>gain')).toBeGreaterThan(0.5)
  await vi.waitFor(() => expect(view.glow('osc>gain')).toBeLessThan(0.05), 2000)
  view.destroy()
})

test('takes saved cells, and says where every node is after a drop', async () => {
  const element = mount()
  const onmove = vi.fn()
  const view = await createView(element, { onselect: vi.fn(), onmove })
  view.update({ ...idle, graph: drone, cells: { osc: [3, 0], gone: [0, 0] } })
  await frames(3)
  expect(view.locate('osc')!.x).toBeGreaterThan(view.locate('out')!.x)
  view.update({ ...idle, graph: drone })
  await frames(3)
  const start = view.locate('osc')!
  const canvas = element.querySelector('canvas')!
  const to = { x: start.x, y: start.y - 170 }
  pointer(canvas, 'pointerdown', start)
  pointer(canvas, 'pointermove', to)
  await frames(3)
  pointer(canvas, 'pointerup', to)
  await vi.waitFor(() => expect(onmove).toHaveBeenCalledOnce())
  const cells = onmove.mock.calls[0]![0] as Record<string, [number, number]>
  expect(Object.keys(cells).toSorted((a, b) => a.localeCompare(b))).toEqual(['gain', 'osc', 'out'])
  const dropped = view.locate('osc')!
  // as long as nothing saved them, they are kept
  view.update({ ...idle, graph: drone, selected: ['osc'] })
  expect(view.locate('osc')).toEqual(dropped)
  view.update({ ...idle, graph: drone, cells })
  await frames(3)
  expect(view.locate('osc')).toEqual(dropped)
  // the block was taken out of the file
  view.update({ ...idle, graph: drone })
  await frames(3)
  expect(view.locate('osc')!.y).toBeCloseTo(start.y, 0)
  view.destroy()
})

const filtered = (type: string): Graph => ({
  nodes: [node('filter', type), node('out', 'AudioDestinationNode', 1, 0)],
  edges: [edge('filter', 'out')],
})
const filterLive = (frequency: number): NodeLive => ({
  ...live(1),
  params: {
    frequency: { value: frequency, default: 350 },
    Q: { value: 1, default: 1 },
    gain: { value: 0, default: 0 },
    detune: { value: 0, default: 0 },
  },
  settings: { type: { value: 'lowpass' } },
})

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

/** A press at `from`, moved by `by`, and let go. */
async function drag(
  canvas: HTMLCanvasElement,
  from: { x: number; y: number },
  by: [number, number],
) {
  const to = { x: from.x + by[0], y: from.y + by[1] }
  pointer(canvas, 'pointerdown', from)
  pointer(canvas, 'pointermove', { x: from.x + by[0] / 2, y: from.y + by[1] / 2 })
  await frames(2)
  pointer(canvas, 'pointermove', to)
  await frames(2)
  pointer(canvas, 'pointerup', to)
  await frames(3)
}

async function knobs() {
  const element = mount()
  const on = { onselect: vi.fn(), onpreview: vi.fn(), onedit: vi.fn(), onprop: vi.fn() }
  const view = await createView(element, on)
  const show = async (more: object = {}) => {
    view.update({ ...idle, graph: filtered('BiquadFilterNode'), ...more })
    view.live({ filter: filterLive(200) })
    await frames(3)
  }
  await show()
  return { element, on, view, show, canvas: element.querySelector('canvas')! }
}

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

/** A place on the disc of the filter: 0,0 the middle, 1 the rim. */
function onDisc(view: View, x: number, y: number) {
  const middle = view.locate('filter')!
  const port = view.locatePort('filter', 'in:0')!
  const radius = (Math.hypot(port.x - middle.x, port.y - middle.y) * NODE.radius) / placeOf('in')
  return { x: middle.x + x * radius, y: middle.y + y * radius }
}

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

const keyboard: Graph = {
  nodes: [node('keyboard:keys', 'Keyboard', 0, 1), node('instrument:hit', 'Instrument', 1, 0)],
  edges: [{ ...edge('keyboard:keys', 'instrument:hit'), kind: 'event' }],
}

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

/** A node alone, with no ports: nothing is drawn but its body and what is on it. */
const alone = (type: string): Graph => ({ nodes: [node('solo', type, 0, 0)], edges: [] })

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

const later = () => new Promise((done) => setTimeout(done, 250))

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

const param = (value: number, standard = value) => ({ value, default: standard })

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
