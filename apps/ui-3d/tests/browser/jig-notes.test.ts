// A cable of notes is drawn from the port for notes of a plugin that sends MIDI to that of one that takes it, in both views.
import { expect, test, vi } from 'vite-plus/test'
import { createView } from '../../src/index.ts'
import { edge, node } from '../graph.ts'
import { frames, idle, mount, pinView, pointer } from './view-helpers.ts'

pinView()

const plugin = (id: string, midi: { in: boolean; out: boolean }) => ({
  ...node(id, 'JigNode', 1, 1),
  wam: true,
  midi,
})
const graph = {
  nodes: [
    plugin('melody', { in: true, out: true }),
    plugin('strings', { in: true, out: false }),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('strings', 'out')],
}

for (const technical of [false, true]) {
  test(`${technical ? 'in the boxes' : 'in the honeycomb'}: from the port for notes of one plugin to that of another`, async () => {
    const onconnect = vi.fn()
    const element = mount()
    const view = await createView(element, { onselect: vi.fn(), onconnect })
    view.update({ ...idle, graph, technical, connectable: true })
    await frames(3)
    const canvas = element.querySelector('canvas')!
    const from = view.locatePort('melody', 'out:note')
    expect(from, 'the port for notes is there').toBeDefined()
    pointer(canvas, 'pointerdown', from!)
    pointer(canvas, 'pointermove', view.locate('strings')!)
    await frames(3)
    const to = view.locatePort('strings', 'in:note')!
    expect(to, 'and the one that takes them').toBeDefined()
    pointer(canvas, 'pointermove', to)
    pointer(canvas, 'pointerup', to)
    expect(onconnect).toHaveBeenCalledWith('melody', 'strings', undefined, {
      from: 'out:note',
      to: 'in:note',
    })
    view.destroy()
  })
}

test('sound does not go to the port for notes: the output for sound of the same plugin connects to the input for sound', async () => {
  const onconnect = vi.fn()
  const element = mount()
  const view = await createView(element, { onselect: vi.fn(), onconnect })
  view.update({ ...idle, graph, connectable: true })
  await frames(3)
  const canvas = element.querySelector('canvas')!
  pointer(canvas, 'pointerdown', view.locatePort('melody', 'out:0')!)
  pointer(canvas, 'pointermove', view.locate('strings')!)
  await frames(3)
  const to = view.locatePort('strings', 'in:0')!
  pointer(canvas, 'pointermove', to)
  pointer(canvas, 'pointerup', to)
  // no ports are told: it is a cable of sound
  expect(onconnect).toHaveBeenCalledWith('melody', 'strings', undefined)
  view.destroy()
})
