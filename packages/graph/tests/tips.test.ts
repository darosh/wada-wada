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
  expect(refused('tip:main', 'tip:main')).toThrow('from a tip')
})

test('a tip is about another tip, and the cable is taken away as any other', () => {
  const on = edited(code, { type: 'connect', from: 'tip:loose', to: 'tip:main' })
  expect(tips(on)!.loose).toEqual({ text: 'Loose', to: ['tip:main'] })
  expect(graphOf(on).edges.map((e) => e.id)).toContain('tip:loose>tip:main')
  expect(() => edited(on, { type: 'connect', from: 'tip:loose', to: 'tip:main' })).toThrow(
    'already connected',
  )
  const off = edited(on, { type: 'disconnect', edge: 'tip:loose>tip:main' })
  expect(tips(off)!.loose).toEqual({ text: 'Loose' })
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
    .replace('  "tips": {', '  "sliders": {"level": {"to":"gain","param":"gain"}},\n  "tips": {')
  const graph = withEvents({ nodes: [gain], edges: [] }, document)
  expect(graph.nodes.some((n) => n.id === 'slider:level')).toBe(true)
  const next = applyChanges(
    document,
    editChanges(document, graph, { type: 'connect', from: 'tip:sl', to: 'slider:level' }),
  )
  expect(tips(next)!.sl).toEqual({ text: 'Sl', to: ['slider:level'] })
})

const inline = `const ctx = new AudioContext()
/** @tip Keep it low */
const gain = new GainNode(ctx)
const out = new GainNode(ctx)
`
const at = (text: string, find: string) => ({
  ...gain,
  id: find,
  key: find,
  source: { ...gain.source!, start: text.indexOf(find), end: text.indexOf(find) + find.length },
})

test('a /** @tip */ comment is a tip about the first node of the statement below it', () => {
  const nodes = [at(inline, 'gain'), at(inline, 'out')]
  const graph = withEvents({ nodes, edges: [] }, inline)
  expect(graph.nodes.find((n) => n.id === 'tip:@1')?.event).toEqual({
    kind: 'tip',
    text: 'Keep it low',
  })
  expect(graph.edges.map((e) => e.id)).toEqual(['tip:@1>gain'])
})

test('an inline tip is about the first node of a statement that makes several', () => {
  const doc = `/** @tip Oscillator */\nconst osc = new Tone.Oscillator({\n  type: 'custom',\n})\n`
  const nodes = [at(doc, 'Tone.Oscillator'), at(doc, 'custom')]
  const graph = withEvents({ nodes: nodes.toReversed(), edges: [] }, doc)
  expect(graph.edges.map((e) => e.id)).toEqual(['tip:@1>Tone.Oscillator'])
})

test('an inline tip with no node in the statement below is about the next node', () => {
  const doc = `/** @tip Hello */\nlet n = 1\nconst g = new GainNode(ctx)\n`
  const graph = withEvents({ nodes: [at(doc, 'g')], edges: [] }, doc)
  expect(graph.edges.map((e) => e.id)).toEqual(['tip:@1>g'])
})

test('the text of an inline tip is changed in its comment, and its mark is that text', () => {
  const graph = graphOf(inline)
  const tip = graph.nodes.find((n) => n.id === 'tip:@1')!
  expect(inline.slice(tip.source!.start, tip.source!.end)).toBe('Keep it low')
  const next = edited(inline, { type: 'setProp', node: 'tip:@1', prop: 'text', value: 'Louder' })
  expect(next).toBe(inline.replace('Keep it low', 'Louder'))
})

test('an inline tip is deleted with its comment, and its cable is not edited', () => {
  expect(edited(inline, { type: 'delete', node: 'tip:@1' })).toBe(
    inline.replace('/** @tip Keep it low */\n', ''),
  )
  expect(() => edited(inline, { type: 'connect', from: 'tip:@1', to: 'gain' })).toThrow('below')
})

test('an inline tip above a class is about every instance of it', () => {
  const doc = `/** @tip Wobbles */\nexport class Tremolo extends GainNode {}\nconst a = new Tremolo(ctx)\nconst b = new Tremolo(ctx)\nconst c = new GainNode(ctx)\n`
  const of = (id: string, type: string) => ({ ...at(doc, id), type })
  const graph = withEvents(
    { nodes: [of('a', 'Tremolo'), of('b', 'Tremolo'), of('c', 'GainNode')], edges: [] },
    doc,
  )
  expect(graph.edges.map((e) => e.id)).toEqual(['tip:@1>a', 'tip:@1>b'])
})
