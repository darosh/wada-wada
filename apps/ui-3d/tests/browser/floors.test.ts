import { emptyGraph, type Graph } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView, type ViewState } from '../../src/index.ts'
import { MOTION, PANEL } from '../../src/config.ts'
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
      await userEvent.click(panel, { position: { x: PANEL.width / 2, y } })
      await wait(MOTION.tilt.ms + 200)
    },
    /** The circle of a floor on the lower half. */
    floor: async (n: number) => {
      const circle = panel.querySelector<SVGElement>(`[data-slot="${n}"]`)!
      const { top, height: h } = circle.getBoundingClientRect()
      const at = top + h / 2 - panel.getBoundingClientRect().top
      await userEvent.click(panel, { position: { x: PANEL.to + 8, y: at } })
      await wait(MOTION.floor.ms + 200)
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
  const { view, canvas, tilt, floor, floors } = await setup({ selected: ['gain'] })
  await tilt(60)
  const others = ['filter', 'gain', 'out'].map((id) => view.locate(id)!)
  const from = view.locate('osc')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: from,
    targetPosition: { x: from.x + 30, y: from.y - 190 },
  })
  await wait(MOTION.floor.ms)
  // one node is on the floor above, and the camera with it
  expect(floors()).toEqual([2, 1, 0, -1])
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
  await wait(MOTION.floor.ms)
  expect(floors()).toEqual([1, 0, -1])
  await floor(1)
  const again = view.locate('osc')!
  await userEvent.dragAndDrop(canvas, canvas, {
    sourcePosition: again,
    targetPosition: { x: again.x + 30, y: again.y - 100 },
  })
  await wait(MOTION.floor.ms)
  // the floor that the arrow showed has a node now
  expect(panel.querySelector('[data-floor="1"]')).not.toBeNull()
  expect(floors()).toEqual([2, 1, 0, -1])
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
  expect(flat.y - view.locate('osc')!.y).toBeCloseTo(100, -1)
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
  await wait(MOTION.floor.ms)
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
  await userEvent.click(panel, { position: { x: 8, y: button.top + button.height / 2 - box.top } })
  expect(onselect).toHaveBeenCalledWith('gain', true)
  expect(onselect).toHaveBeenCalledWith('osc', true)
  view.destroy()
})
