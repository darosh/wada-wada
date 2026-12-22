import { expect, test, vi } from 'vite-plus/test'
import { createView } from '../../src/index.ts'
import { edge, node } from '../graph.ts'
import { frames, idle, mount, pinView, pointer } from './view-helpers.ts'

pinView()

const graph = {
  nodes: [
    node('osc', 'OscillatorNode', 0, 1),
    node('g'),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('g', 'out')],
}

async function started() {
  const onconnect = vi.fn()
  const element = mount()
  const view = await createView(element, { onselect: vi.fn(), onconnect })
  view.update({ ...idle, graph, technical: true, connectable: true })
  await frames(3)
  return { view, onconnect, canvas: element.querySelector('canvas')! }
}

test('a cable from an output to a param row connects that param', async () => {
  const { view, onconnect, canvas } = await started()
  const from = view.locatePort('osc', 'out:0')!
  // while the cable is drawn all ports are there, the param row is the target
  pointer(canvas, 'pointerdown', from)
  pointer(canvas, 'pointermove', view.locate('g')!)
  await frames(3)
  const to = view.locatePort('g', 'param:gain')!
  pointer(canvas, 'pointermove', to)
  pointer(canvas, 'pointerup', to)
  expect(onconnect).toHaveBeenCalledWith('osc', 'g', 'gain')
  view.destroy()
})

test('let go over the middle of a box, it takes the sound input', async () => {
  const { view, onconnect, canvas } = await started()
  const from = view.locatePort('osc', 'out:0')!
  pointer(canvas, 'pointerdown', from)
  const over = view.locate('g')!
  pointer(canvas, 'pointermove', over)
  pointer(canvas, 'pointerup', over)
  expect(onconnect).toHaveBeenCalledWith('osc', 'g', undefined)
  view.destroy()
})

test('let go on nothing connects nothing', async () => {
  const { view, onconnect, canvas } = await started()
  const from = view.locatePort('osc', 'out:0')!
  pointer(canvas, 'pointerdown', from)
  pointer(canvas, 'pointerup', { x: 5, y: 5 })
  expect(onconnect).not.toHaveBeenCalled()
  view.destroy()
})
