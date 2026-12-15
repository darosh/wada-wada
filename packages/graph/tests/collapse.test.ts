import { expect, test } from 'vite-plus/test'
import {
  cablesBehind,
  collapseGraph,
  type Graph,
  type GraphEdge,
  type GraphNode,
} from '../src/index.ts'

const node = (id: string, extra: Partial<GraphNode> = {}): GraphNode => ({
  id,
  key: id,
  type: 'GainNode',
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
  ...extra,
})
const edge = (from: string, to: string, extra: Partial<GraphEdge> = {}): GraphEdge => ({
  id: `${from}>${to}`,
  from,
  to,
  kind: 'audio',
  output: 0,
  input: 0,
  sources: [],
  live: 1,
  total: 1,
  ...extra,
})

// osc -> tremolo, tremolo -> amp -> output -> out, and an lfo that is in it
const graph = (): Graph => ({
  nodes: [
    node('osc'),
    node('tremolo', { members: ['amp', 'output', 'lfo'] }),
    node('amp', { within: 'tremolo' }),
    node('output', { within: 'tremolo' }),
    node('lfo', { within: 'tremolo' }),
    node('out'),
  ],
  edges: [
    edge('osc', 'tremolo'),
    edge('tremolo', 'amp'),
    edge('lfo', 'amp', { param: 'gain', kind: 'modulation', id: 'lfo>amp.gain' }),
    edge('amp', 'output'),
    edge('output', 'out'),
  ],
})

test('nothing collapsed is the same graph', () => {
  const all = graph()
  expect(collapseGraph(all, [])).toBe(all)
  expect(collapseGraph(all, ['osc'])).toBe(all)
})

test('a collapsed node hides its members, and cables from them come from it', () => {
  const shown = collapseGraph(graph(), ['tremolo'])
  expect(shown.nodes.map((n) => n.id)).toEqual(['osc', 'tremolo', 'out'])
  expect(shown.edges.map((e) => e.id)).toEqual(['osc>tremolo', 'tremolo>out'])
})

test('cables to the parameter of a member go to the node, as audio', () => {
  const all = graph()
  all.nodes.push(node('wobble'))
  all.edges.push(
    edge('wobble', 'amp', { param: 'gain', kind: 'modulation', id: 'wobble>amp.gain' }),
  )
  const shown = collapseGraph(all, ['tremolo'])
  expect(shown.edges.find((e) => e.from === 'wobble')).toMatchObject({
    id: 'wobble>tremolo',
    to: 'tremolo',
    param: undefined,
    kind: 'audio',
  })
})

test('the outer of two collapsed nodes takes the inner one with its members', () => {
  const all: Graph = {
    nodes: [
      node('outer', { members: ['inner', 'a', 'b'] }),
      node('inner', { members: ['b'], within: 'outer' }),
      node('a', { within: 'outer' }),
      node('b', { within: 'inner' }),
      node('out'),
    ],
    edges: [edge('inner', 'b'), edge('b', 'a'), edge('b', 'out'), edge('a', 'out')],
  }
  const shown = collapseGraph(all, ['inner', 'outer'])
  expect(shown.nodes.map((n) => n.id)).toEqual(['outer', 'out'])
  // both cables to `out` are one
  expect(shown.edges).toHaveLength(1)
  expect(shown.edges[0]).toMatchObject({ id: 'outer>out', live: 2, total: 2 })
})

const site = (start: number) => ({
  file: 'index.js',
  start,
  end: start + 10,
  line: 1,
  kind: 'call' as const,
  literals: [],
})

test('a cable of the collapsed view is the cable of the code that has its connect', () => {
  // the output inside the note is connected where the code connects the note
  const inner: Graph = {
    nodes: [node('note', { members: ['output'] }), node('output', { within: 'note' }), node('out')],
    edges: [
      edge('output', 'out', { sources: [site(40)] }),
      edge('osc', 'output', { sources: [site(10)] }),
    ],
  }
  const view = collapseGraph(inner, ['note'])
  expect(view.edges.map((e) => e.id)).toEqual(['note>out', 'osc>note'])
  expect(cablesBehind(inner, view, 'note>out')).toEqual(['output>out'])
  expect(cablesBehind(inner, view, 'osc>note')).toEqual(['osc>output'])
  // a cable of the code is itself, and what is not there is nothing
  expect(cablesBehind(inner, inner, 'output>out')).toEqual(['output>out'])
  expect(cablesBehind(inner, view, 'nowhere')).toEqual([])
})
