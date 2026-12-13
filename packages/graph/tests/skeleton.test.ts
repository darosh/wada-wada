import { expect, test } from 'vite-plus/test'
import {
  emptyGraph,
  withSkeleton,
  type Graph,
  type GraphEdge,
  type GraphNode,
} from '../src/index.ts'

const node = (id: string): GraphNode => ({
  id,
  key: `key ${id}`,
  type: 'GainNode',
  instances: { created: 2, alive: 1, started: 1, ended: 1 },
  params: {},
  props: {},
})
const edge = (from: string, to: string): GraphEdge => ({
  id: `${from}>${to}`,
  from,
  to,
  kind: 'audio',
  output: 0,
  input: 0,
  sources: [],
  live: 1,
  total: 3,
})
const warm: Graph = { nodes: [node('a'), node('b')], edges: [edge('a', 'b')] }

test('what only the warm-up made stays, with nothing of that run', () => {
  const merged = withSkeleton(emptyGraph(), warm)
  expect(merged.nodes.map((n) => [n.id, n.key, n.instances])).toEqual([
    ['a', '', { created: 0, alive: 0, started: 0, ended: 0 }],
    ['b', '', { created: 0, alive: 0, started: 0, ended: 0 }],
  ])
  expect(merged.edges.map((e) => [e.id, e.live, e.total])).toEqual([['a>b', 0, 0]])
})

test('the real run replaces in place, and what is new comes last', () => {
  const real: Graph = { nodes: [node('c'), node('b')], edges: [edge('c', 'b'), edge('a', 'b')] }
  const merged = withSkeleton(real, warm)
  expect(merged.nodes.map((n) => [n.id, n.key])).toEqual([
    ['a', ''],
    ['b', 'key b'],
    ['c', 'key c'],
  ])
  expect(merged.nodes[1]).toBe(real.nodes[1])
  expect(merged.edges.map((e) => [e.id, e.total])).toEqual([
    ['a>b', 3],
    ['c>b', 3],
  ])
})

test('without a skeleton the graph is as it is', () => {
  expect(withSkeleton(warm, emptyGraph())).toEqual(warm)
})
