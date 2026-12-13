import { expect, test } from 'vite-plus/test'
import { findAt, sourcesOf, type Graph, type SourceSite } from '../src/index.ts'

const site = (start: number, end: number): SourceSite => ({
  file: 'index.js',
  start,
  end,
  line: 1,
  kind: 'call',
  literals: [],
})
const node = (id: string, source: SourceSite) => ({
  id,
  key: id,
  type: 'GainNode',
  source,
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
})
const edge = (from: string, to: string, source: SourceSite) => ({
  id: `${from}>${to}`,
  from,
  to,
  kind: 'audio' as const,
  output: 0,
  input: 0,
  sources: [source],
  live: 1,
  total: 1,
})
// a.connect(b).connect(c): the inner call is part of the outer one
const graph: Graph = {
  nodes: [node('a', site(0, 10))],
  edges: [edge('a', 'b', site(20, 32)), edge('b', 'c', site(20, 44))],
}

test('finds the smallest piece of source around a position', () => {
  expect(findAt(graph, 5)).toEqual(['a'])
  expect(findAt(graph, 25)).toEqual(['a>b'])
  expect(findAt(graph, 40)).toEqual(['b>c'])
  expect(findAt(graph, 15)).toEqual([])
})

test('lists the sources of a node or edge', () => {
  expect(sourcesOf(graph, 'a').map((s) => s.start)).toEqual([0])
  expect(sourcesOf(graph, 'b>c').map((s) => s.end)).toEqual([44])
})
