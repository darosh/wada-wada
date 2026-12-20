import { emptyGraph, withSkeleton, type Graph } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView, themeNames, type ViewState } from '../../src/index.ts'
import { edge, node } from '../graph.ts'
import {
  chain,
  differ,
  drone,
  frames,
  idle,
  live,
  mount,
  pinView,
  pointer,
  tiltTo,
} from './view-helpers.ts'

pinView()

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
