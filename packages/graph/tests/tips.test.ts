import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  collapseGraph,
  editChanges,
  removalReason,
  readMeta,
  stripMeta,
  withEvents,
  withTipCables,
  type Edit,
  type Graph,
} from '../src/index.ts'

const code = `const ctx = new AudioContext()
const gain = new GainNode(ctx)

/* @wada
{
  "version": 2,
  "tips": {
    "main": {"text":"Main","to":["gain","gone"]},
    "loose": {"text":"Loose"}
  }
}
*/
`

const gain = {
  id: 'gain',
  key: 'gain',
  type: 'GainNode',
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  source: {
    file: 'index.js',
    start: code.indexOf('new GainNode'),
    end: code.indexOf('(ctx)\n') + 5,
    line: 2,
    kind: 'call' as const,
    variable: 'gain',
    literals: [],
  },
  params: {},
  props: {},
}
const graphOf = (document: string): Graph => withEvents({ nodes: [gain], edges: [] }, document)

const edited = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, graphOf(document), edit))
const refused = (from: string, to: string) => () => edited(code, { type: 'connect', from, to })
const tips = (document: string) => readMeta(document).meta!.tips

test('a tip has a cable to each node that it is about and that there is', () => {
  expect(graphOf(code).edges.map((e) => [e.id, e.kind])).toEqual([['tip:main>gain', 'tip']])
})

test('a tip that is not among the nodes has no cable', () => {
  expect(withTipCables(code, [gain], [])).toEqual([])
})

test('the text of a tip is set as a prop, in the metadata block alone', () => {
  const next = edited(code, { type: 'setProp', node: 'tip:loose', prop: 'text', value: 'Louder' })
  expect(tips(next)!.loose).toEqual({ text: 'Louder' })
  expect(stripMeta(next)).toBe(stripMeta(code))
})

test('a tip has no other prop', () => {
  expect(() =>
    edited(code, { type: 'setProp', node: 'tip:loose', prop: 'size', value: 'big' }),
  ).toThrow()
})

test('a tip is connected and disconnected in the metadata block alone', () => {
  const on = edited(code, { type: 'connect', from: 'tip:loose', to: 'gain' })
  expect(tips(on)!.loose).toEqual({ text: 'Loose', to: ['gain'] })
  expect(on.split('/* @wada')[0]).toBe(code.split('/* @wada')[0])
  const off = edited(on, { type: 'disconnect', edge: 'tip:loose>gain' })
  expect(tips(off)!.loose).toEqual({ text: 'Loose' })
})

test('a tip is connected only once, and only from the tip', () => {
  expect(refused('tip:main', 'gain')).toThrow('already connected')
  expect(refused('gain', 'tip:main')).toThrow('from a tip')
  expect(refused('tip:main', 'tip:loose')).toThrow('from a tip')
})

test('the cable of a tip can be removed as any other', () => {
  const edit = { type: 'disconnect', edge: 'tip:main>gain' } as const
  expect(removalReason(code, graphOf(code), edit)).toBeUndefined()
})

test('a deleted node is no longer what a tip is about', () => {
  const next = edited(code, { type: 'delete', node: 'gain' })
  expect(tips(next)!.main).toEqual({ text: 'Main', to: ['gone'] })
})

test('in a collapsed view the cable of a tip to a member stays one of a tip', () => {
  const view = collapseGraph(
    {
      nodes: [
        { ...gain, id: 'synth', members: ['inner'] },
        { ...gain, id: 'inner' },
      ],
      edges: [
        {
          id: 'tip:a>inner',
          from: 'tip:a',
          to: 'inner',
          kind: 'tip',
          output: 0,
          input: 0,
          sources: [],
          live: 0,
          total: 0,
        },
      ],
    },
    ['synth'],
  )
  expect(view.edges.map((e) => [e.id, e.kind])).toEqual([['tip:a>synth', 'tip']])
})

test('a tip is about a slider as about any node', () => {
  const document = code
    .replace('"loose": {"text":"Loose"}', '"loose": {"text":"Loose"},\n    "sl": {"text":"Sl"}')
    .replace(
      '"version": 2,',
      '"version": 2,\n  "sliders": {"level": {"to":"gain","param":"gain"}},',
    )
  const graph = withEvents({ nodes: [gain], edges: [] }, document)
  expect(graph.nodes.some((n) => n.id === 'slider:level')).toBe(true)
  const next = applyChanges(
    document,
    editChanges(document, graph, { type: 'connect', from: 'tip:sl', to: 'slider:level' }),
  )
  expect(tips(next)!.sl).toEqual({ text: 'Sl', to: ['slider:level'] })
})
