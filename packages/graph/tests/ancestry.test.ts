import { expect, test } from 'vite-plus/test'
import { buildGraph, type Report } from '../src/index.ts'

const node = (key: string, type: string, bases?: string[]) => ({
  key,
  type,
  ...(bases ? { bases } : {}),
  created: 1,
  collected: 0,
  started: 0,
  ended: 0,
  params: {},
  props: {},
})

test('the class chain of a node of the report is on the node of the graph', () => {
  const report: Report = {
    contexts: [{}],
    nodes: [
      node('a', 'AbuelaNode', ['AbuelaNode', 'WamNode', 'AudioWorkletNode']),
      node('g', 'GainNode'),
    ],
    edges: [],
    reached: [],
  } as unknown as Report
  const { nodes } = buildGraph(report, [])
  expect(nodes.find((n) => n.type === 'AbuelaNode')?.bases).toEqual([
    'AbuelaNode',
    'WamNode',
    'AudioWorkletNode',
  ])
  expect(nodes.find((n) => n.type === 'GainNode')).not.toHaveProperty('bases')
})
