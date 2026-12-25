import { expect, test } from 'vite-plus/test'
import { buildGraph, editChanges, paramEditing, type Report } from '../src/index.ts'

const CODE = 'const wam = new Whatever()\n'
const report = {
  contexts: [{}],
  nodes: [
    {
      key: 'w',
      type: 'AbuelaNode',
      bases: ['AbuelaNode', 'WamNode', 'AudioWorkletNode'],
      created: 1,
      collected: 0,
      started: 0,
      ended: 0,
      params: {},
      props: {},
    },
  ],
  edges: [],
  reached: [],
} as unknown as Report

test('a parameter of a module is set live, and the text has nothing to change', () => {
  const graph = buildGraph(report, [])
  const id = graph.nodes.find((n) => n.type === 'AbuelaNode')!.id
  expect(paramEditing(CODE, graph, id, 'gain')).toEqual({ inputs: [], live: true })
  expect(
    editChanges(CODE, graph, { type: 'setParam', node: id, param: 'gain', value: 0.2 }),
  ).toEqual([])
})
