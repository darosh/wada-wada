import { emptyGraph, type Graph } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView, type ViewState } from '../../src/index.ts'
import { PANEL } from '../../src/config.ts'
import { settled } from '../../../../vitest.wait.ts'
import { tiltY } from '../../src/panel.ts'
import { edge, node } from '../graph.ts'

const idle: ViewState = {
  graph: emptyGraph(),
  selected: [],
  playing: false,
  errors: 0,
  document: 0,
}

const row: Graph = {
  nodes: [
    node('osc', 'OscillatorNode', 0, 1),
    node('filter', 'BiquadFilterNode'),
    node('gain'),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('osc', 'filter'), edge('filter', 'gain'), edge('gain', 'out')],
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/**
 * Until the camera has come to where it was sent. The panel draws the tilt and the floor of
 * the camera on every frame, so it is at rest when the camera is. A frame of a busy
 * machine is a long one, and a wait of the time that the move takes would end in the middle.
 */
const arrived = (panel: HTMLElement) => settled(() => panel.innerHTML)

async function setup(state: Partial<ViewState> = {}) {
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  const view = await createView(element, { onselect: vi.fn() })
  view.update({ ...idle, graph: row, grid: true, ...state })
  await wait(100)
  const panel = element.querySelector<HTMLElement>('[data-panel]')!
  const { height } = panel.getBoundingClientRect()
  const half = height / 2
  return {
    element,
    view,
    panel,
    canvas: element.querySelector('canvas')!,
    /** The tilt on the upper half of the panel. */
    tilt: async (degrees: number) => {
      const y = tiltY(degrees, half)
      await userEvent.click(panel, { position: { x: PANEL.wider + PANEL.width / 2, y } })
      await arrived(panel)
    },
    /** The circle of a floor on the lower half. */
    floor: async (n: number) => {
      const circle = panel.querySelector<SVGElement>(`[data-slot="${n}"]`)!
      const { top, height: h } = circle.getBoundingClientRect()
      const at = top + h / 2 - panel.getBoundingClientRect().top
      await userEvent.click(panel, { position: { x: 8, y: at } })
      await arrived(panel)
    },
    floors: () =>
      [...panel.querySelectorAll('[data-slot]')].map((e) => +e.getAttribute('data-slot')!),
  }
}

test('the panel tilts the camera in steps and chooses a floor', async () => {
  const errors = vi.spyOn(console, 'error')
  const { view, tilt, floor, floors } = await setup()
  const flat = view.locate('osc')!
  // one row of nodes, turned about its own line: it stays
  await tilt(60)
  expect(view.locate('osc')!.y).toBeCloseTo(flat.y, 0)
  await tilt(90)
  await page.screenshot({ path: '__screenshots__/tilt-edge.png' })
  await tilt(0)
  expect(view.locate('osc')!.y).toBeCloseTo(flat.y, 0)
  // one floor, with one more each way
  expect(floors()).toEqual([1, 0, -1])
  await tilt(60)
  await floor(1)
  // the camera went up a floor: what is on the floor below is lower on the screen
  expect(view.locate('osc')!.y).toBeGreaterThan(flat.y + 20)
  await page.screenshot({ path: '__screenshots__/floor-up.png' })
  expect(floors()).toEqual([2, 1, 0, -1])
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})

test('a node dragged past the cells of its floor lands on another, and the camera stays', async () => {
  const { view, canvas, panel, tilt, floor, floors } = await setup({ selected: ['gain'] })
  await tilt(60)
  const others = ['filter', 'gain', 'out'].map((id) => view.locate(id)!)
  const from = view.locate('osc')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: from,
    targetPosition: { x: from.x + 30, y: from.y - 260 },
  })
  // one node is on the floor above, and the camera with it
  await vi.waitFor(() => expect(floors()).toEqual([2, 1, 0, -1]), 20_000)
  await arrived(panel)
  // nothing that stayed moved on the screen
  for (const [i, id] of ['filter', 'gain', 'out'].entries()) {
    expect(view.locate(id)!.x).toBeCloseTo(others[i]!.x, 1)
    expect(view.locate(id)!.y).toBeCloseTo(others[i]!.y, 1)
  }
  expect(view.locate('osc')!.y).toBeLessThan(from.y - 20)
  // the camera did not move: going to the floor that it is on changes nothing
  await floor(0)
  expect(view.locate('gain')!.y).toBeCloseTo(others[1]!.y, 1)
  await page.screenshot({ path: '__screenshots__/floor-drop.png' })
  view.destroy()
})

test('at no tilt a drag lands on the floor that the arrow shows', async () => {
  const { view, canvas, panel, floor, floors } = await setup()
  const from = view.locate('osc')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: from,
    targetPosition: { x: from.x + 30, y: from.y - 190 },
  })
  await vi.waitFor(() => expect(floors()).toEqual([1, 0, -1]), 20_000)
  await arrived(panel)
  await floor(1)
  const again = view.locate('osc')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: again,
    targetPosition: { x: again.x + 30, y: again.y - 100 },
  })
  // the floor that the arrow showed has a node now
  await vi.waitFor(() => expect(panel.querySelector('[data-floor="1"]')).not.toBeNull(), 20_000)
  await vi.waitFor(() => expect(floors()).toEqual([2, 1, 0, -1]), 20_000)
  view.destroy()
})

test('panning up and down on a tilted view goes along the floors, and tilting back finds the same view', async () => {
  const { view, canvas, tilt } = await setup()
  const flat = view.locate('osc')!
  await tilt(60)
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: { x: 400, y: 500 },
    targetPosition: { x: 400, y: 400 },
  })
  // the cursor held the view: it went as far as the pointer
  // (a perspective camera holds the floor under the cursor only at its middle)
  expect(Math.abs(flat.y - view.locate('osc')!.y - 100)).toBeLessThan(12)
  await tilt(0)
  expect(view.locate('osc')!.x).toBeCloseTo(flat.x, 0)
  expect(view.locate('osc')!.y).toBeCloseTo(flat.y, 0)
  view.destroy()
})

test('a floor can be hidden with its dot, and shown again', async () => {
  const { view, panel } = await setup()
  const dot = () => panel.querySelector<SVGElement>('[data-floor="0"]')!
  const press = async () => {
    const box = dot().getBoundingClientRect()
    await userEvent.click(panel, {
      position: {
        x: box.left + box.width / 2 - panel.getBoundingClientRect().left,
        y: box.top + box.height / 2 - panel.getBoundingClientRect().top,
      },
    })
  }
  await press()
  expect(dot().getAttribute('data-seen')).toBe('false')
  await press()
  expect(dot().getAttribute('data-seen')).toBe('true')
  view.destroy()
})

test('a floor is written as a third number, and read back', async () => {
  const onmove = vi.fn()
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  const view = await createView(element, { onselect: vi.fn(), onmove })
  view.update({ ...idle, graph: row, cells: { osc: [0, 0, 1], out: [3, 0] } })
  await wait(100)
  // floor 0 keeps two numbers
  expect(view.cells().osc).toEqual([0, 0, 1])
  expect(view.cells().out).toEqual([3, 0])
  expect(element.querySelector('[data-floor="1"]')).not.toBeNull()
  // a new node goes on the floor that the arrow shows, in the same way
  expect(view.freeCell('GainNode')).toHaveLength(2)
  view.destroy()
})

test('a group follows the node in hand as one node would go', async () => {
  const { view, canvas } = await setup({ selected: ['filter', 'gain'] })
  const [filter, gain] = [view.locate('filter')!, view.locate('gain')!]
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: filter,
    targetPosition: { x: filter.x, y: filter.y - 170 },
  })
  await vi.waitFor(() => expect(view.locate('filter')!.y).toBeLessThan(filter.y - 100), 20_000)
  await settled(() => [view.locate('filter'), view.locate('gain')])
  const [after, other] = [view.locate('filter')!, view.locate('gain')!]
  expect(after.y).toBeLessThan(filter.y - 100)
  // the other one went by the same
  expect(other.y - gain.y).toBeCloseTo(after.y - filter.y, 0)
  expect(other.x - gain.x).toBeCloseTo(after.x - filter.x, 0)
  view.destroy()
})

test('hiding a floor deselects its nodes', async () => {
  const onselect = vi.fn()
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  const view = await createView(element, { onselect })
  view.update({ ...idle, graph: row, selected: ['gain', 'osc'] })
  await wait(100)
  const panel = element.querySelector<HTMLElement>('[data-panel]')!
  const button = panel.querySelector<SVGElement>('[data-floor="0"]')!.getBoundingClientRect()
  const box = panel.getBoundingClientRect()
  await userEvent.click(panel, {
    position: {
      x: PANEL.wider + PANEL.width - PANEL.to / 2,
      y: button.top + button.height / 2 - box.top,
    },
  })
  expect(onselect).toHaveBeenCalledWith('gain', true)
  expect(onselect).toHaveBeenCalledWith('osc', true)
  view.destroy()
})

test('straight from above it is orthographic, tilted it is perspective, and what is in sight stays', async () => {
  const errors = vi.spyOn(console, 'error')
  const { view, tilt } = await setup()
  const flat = view.locate('osc')!
  await tilt(70)
  await page.screenshot({ path: '__screenshots__/projection-tilted.png' })
  expect(view.locate('gain')!.x).toBeGreaterThan(0)
  expect(view.locate('gain')!.x).toBeLessThan(800)
  await tilt(0)
  expect(view.locate('osc')!.x).toBeCloseTo(flat.x, 0)
  expect(view.locate('osc')!.y).toBeCloseTo(flat.y, 0)
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})

test('the lens goes over smoothly, and the wheel zooms a perspective camera', async () => {
  const { view, canvas, tilt } = await setup()
  const x = () => view.locate('out')!.x
  const seen: number[] = []
  const watch = setInterval(() => seen.push(x()), 16)
  await tilt(70)
  clearInterval(watch)

  // no frame jumps: what was far from the middle goes there by small steps
  const steps = seen.slice(1).map((v, i) => Math.abs(v - seen[i]!))
  expect(Math.max(...steps)).toBeLessThan(40)
  const apart = () => view.locate('out')!.x - view.locate('osc')!.x
  const before = apart()
  canvas.dispatchEvent(
    new WheelEvent('wheel', { deltaY: -300, clientX: 400, clientY: 300, bubbles: true }),
  )
  await wait(300)
  expect(apart()).toBeGreaterThan(before * 1.1)
  view.destroy()
})

test('zoomed in before the tilt, the picture keeps its size through the swap of the lens', async () => {
  const { view, canvas, tilt } = await setup()
  for (let i = 0; i < 3; i++) {
    canvas.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -300, clientX: 400, clientY: 300, bubbles: true }),
    )
    await wait(50)
  }
  await wait(200)
  const apart = () => view.locate('out')!.x - view.locate('osc')!.x
  const zoomed = apart()
  await tilt(60)
  // the same size, give or take what perspective does to a row across the middle
  expect(apart() / zoomed).toBeGreaterThan(0.9)
  expect(apart() / zoomed).toBeLessThan(1.1)
  await tilt(0)
  expect(apart() / zoomed).toBeGreaterThan(0.97)
  expect(apart() / zoomed).toBeLessThan(1.03)
  view.destroy()
})

test('the selected nodes shift by a floor, and the floors are written', async () => {
  const onmove = vi.fn()
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  const view = await createView(element, { onselect: vi.fn(), onmove })
  view.update({ ...idle, graph: row, selected: ['gain', 'out'] })
  await wait(100)
  const before = { ...view.cells() }
  view.shiftFloor(1)
  expect(view.cells().gain).toEqual([...before.gain!.slice(0, 2), 1])
  expect(view.cells().out).toEqual([...before.out!.slice(0, 2), 1])
  expect(view.cells().osc).toEqual(before.osc)
  expect(onmove).toHaveBeenCalledOnce()
  view.shiftFloor(-1)
  expect(view.cells().gain).toEqual(before.gain)
  view.destroy()
})

test('seen from above nodes do not overlap: a cell is taken whatever the floor of its node', async () => {
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  const view = await createView(element, { onselect: vi.fn(), onmove: vi.fn() })
  view.update({ ...idle, graph: row, selected: ['gain'] })
  await wait(100)
  const [q, r] = view.cells().gain!
  const [oq, or] = view.cells().osc!
  expect(view.fits([q, r], { node: 'osc' })).toBe(false)
  expect(view.fits([q, r], { node: 'gain' })).toBe(true)
  view.shiftFloor(1)
  // the node is on another floor now, and its cell is still its own
  expect(view.cells().gain).toEqual([q, r, 1])
  expect(view.fits([q, r, 0], { node: 'osc' })).toBe(false)
  expect(view.fits([q, r, 2], { type: 'GainNode' })).toBe(false)
  expect(view.fits([oq, or], { node: 'osc' })).toBe(true)
  // a new node is not given a cell that any floor has taken
  for (const floor of [0, 1, -1]) {
    const [fq, fr, ff = 0] = view.freeCell('GainNode', floor)
    expect(ff).toBe(floor)
    expect(view.fits([fq, fr], { type: 'GainNode' })).toBe(true)
  }
  view.destroy()
})
