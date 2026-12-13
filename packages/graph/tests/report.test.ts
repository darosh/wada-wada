import { expect, test } from 'vite-plus/test'
import { buildGraph, type ReportNode, type SourceSite } from '../src/index.ts'

const site = (start: number, variable?: string, fn?: string): SourceSite => ({
  file: 'index.js',
  start,
  end: start + 1,
  line: 1,
  kind: 'new',
  variable,
  fn,
  literals: [],
})

const node = (key: string, at: number): ReportNode => ({
  key,
  type: 'GainNode',
  site: at,
  created: 3,
  collected: 2,
  started: 0,
  ended: 0,
  params: {},
  props: {},
})

test('names nodes by function and variable, in source order', () => {
  const sites = [site(30), site(20, 'env', 'playHat'), site(10), site(40, 'env', 'playHat')]
  const graph = buildGraph(
    { contexts: [], edges: [], nodes: [0, 1, 2, 3].map((i) => node(`n${i}`, i)) },
    sites,
  )
  expect(graph.nodes.map((n) => n.id)).toEqual([
    'GainNode#1',
    'playHat/env',
    'GainNode#2',
    'playHat/env#2',
  ])
  expect(graph.nodes[0]!.instances).toEqual({ created: 3, alive: 1, started: 0, ended: 0 })
})

test('adds a destination, linked to its context, and tells modulation from audio', () => {
  const edge = { output: 0, input: 0, sites: [1], live: 1, total: 1 }
  const graph = buildGraph(
    {
      contexts: [{ site: 0 }],
      nodes: [node('a', 1)],
      edges: [
        { ...edge, from: 'a', to: 'destination:0' },
        { ...edge, from: 'a', to: 'a', param: 'gain' },
      ],
    },
    [site(0, 'ctx'), site(5, 'amp')],
  )
  expect(graph.nodes.map((n) => [n.id, n.source?.start])).toEqual([
    ['amp', 5],
    ['destination', 0],
  ])
  expect(graph.edges.map((e) => [e.id, e.kind])).toEqual([
    ['amp>destination', 'audio'],
    ['amp>amp.gain', 'modulation'],
  ])
})

test('every context has a destination, connected or not, unless it is retired', () => {
  const graph = buildGraph({ contexts: [{}, { retired: true }, {}], edges: [], nodes: [] }, [])
  expect(graph.nodes.map((n) => n.key)).toEqual(['destination:0', 'destination:2'])
})

test('a variable called destination does not collide with the real one', () => {
  const graph = buildGraph(
    {
      contexts: [{}],
      nodes: [node('a', 0)],
      edges: [
        { from: 'a', to: 'destination:0', output: 0, input: 0, sites: [], live: 1, total: 1 },
      ],
    },
    [site(0, 'destination')],
  )
  expect(graph.edges.map((e) => e.id)).toEqual(['destination#2>destination'])
})

test('names the nodes of a library object after its parts', () => {
  const part = { site: 0, root: 'PluckSynth', name: 'filter' }
  const steps = [{ name: 'lfcf', type: 'LowpassCombFilter' }]
  // made later, so it has no site of its own
  const late = { ...node('a', 0), site: undefined, part: { ...part, steps } }
  const graph = buildGraph({ contexts: [], edges: [], nodes: [late] }, [site(5, 'plucky')])
  expect(graph.nodes[0]!.id).toBe('plucky/lfcf/filter')
  expect(graph.nodes[0]!.source?.start).toBe(5)
  expect(graph.nodes[0]!.group).toEqual([{ name: 'plucky', type: 'PluckSynth' }, ...steps])
})
