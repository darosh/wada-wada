import { expect, test, vi } from 'vite-plus/test'
import type { GraphNode } from '@wada-wada/graph'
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

const text = (id: string, type: 'Tip' | 'Info'): GraphNode => ({
  ...node(id, type, 0, 0),
  event: type === 'Tip' ? { kind: 'tip', text: id } : { kind: 'info', text: id },
})

for (const technical of [true, false])
  test(`a cable from a tip goes to a tip or an info (${technical ? 'technical' : '3D'} view)`, async () => {
    const onconnect = vi.fn()
    const element = mount()
    const view = await createView(element, { onselect: vi.fn(), onconnect })
    const texts = {
      nodes: [text('tip:a', 'Tip'), text('tip:b', 'Tip'), text('info:c', 'Info'), node('g')],
      edges: [],
    }
    view.update({ ...idle, graph: texts, technical, connectable: true })
    await frames(3)
    const canvas = element.querySelector('canvas')!
    for (const id of ['tip:b', 'info:c']) {
      onconnect.mockClear()
      const from = view.locatePort('tip:a', 'out:0')!
      pointer(canvas, 'pointerdown', from)
      pointer(canvas, 'pointermove', view.locate(id)!)
      await frames(3)
      const over = view.locate(id)!
      pointer(canvas, 'pointerup', over)
      expect(onconnect).toHaveBeenCalledWith('tip:a', id, undefined)
    }
    view.destroy()
  })
