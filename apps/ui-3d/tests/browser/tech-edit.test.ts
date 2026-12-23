import { expect, test, vi } from 'vite-plus/test'
import { createView } from '../../src/index.ts'
import { edge, node } from '../graph.ts'
import { frames, idle, laidOut, live, mount, pinView, pointer } from './view-helpers.ts'

pinView()

const graph = {
  nodes: [node('g'), node('out', 'AudioDestinationNode', 1, 0)],
  edges: [edge('g', 'out')],
}
const values = { ...live(1), params: { gain: { value: 1, default: 1, min: 0, max: 10 } } }

async function started(locked: Record<string, string[]> = {}) {
  const [onpreview, onedit, onbuilding] = [vi.fn(), vi.fn(), vi.fn()]
  const element = mount()
  const view = await createView(element, { onselect: vi.fn(), onpreview, onedit, onbuilding })
  view.update({ ...idle, graph, technical: true, locked })
  view.live({ g: values })
  await laidOut(onbuilding)
  const start = view.locatePort('g', 'param:gain')!
  // inside the line, a little right of its left edge
  return {
    view,
    onpreview,
    onedit,
    canvas: element.querySelector('canvas')!,
    on: { ...start, x: start.x + 30 },
  }
}

test('dragging the line of a param changes it, with the value on the way and the chosen one', async () => {
  const { view, onpreview, onedit, canvas, on } = await started()
  pointer(canvas, 'pointerdown', on)
  pointer(canvas, 'pointermove', { x: on.x + 60, y: on.y })
  await frames(2)
  expect(onpreview).toHaveBeenCalled()
  const [, param, value] = onpreview.mock.calls.at(-1)!
  expect(param).toBe('gain')
  expect(value).toBeGreaterThan(1)
  expect(onedit).not.toHaveBeenCalled()
  pointer(canvas, 'pointerup', { x: on.x + 60, y: on.y })
  expect(onedit).toHaveBeenCalledOnce()
  expect(onedit).toHaveBeenCalledWith('g', 'gain', value)
  view.destroy()
})

test('a press that does not move changes nothing', async () => {
  const { view, onedit, canvas, on } = await started()
  pointer(canvas, 'pointerdown', on)
  pointer(canvas, 'pointerup', on)
  expect(onedit).not.toHaveBeenCalled()
  view.destroy()
})

test('what cannot be edited stays', async () => {
  const { view, onpreview, onedit, canvas, on } = await started({ g: ['gain'] })
  pointer(canvas, 'pointerdown', on)
  pointer(canvas, 'pointermove', { x: on.x + 60, y: on.y })
  pointer(canvas, 'pointerup', { x: on.x + 60, y: on.y })
  expect(onpreview).not.toHaveBeenCalled()
  expect(onedit).not.toHaveBeenCalled()
  view.destroy()
})
