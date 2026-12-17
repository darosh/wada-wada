// What an agent reads: the description of the app and a snapshot of the document.
import { expect, test } from 'vite-plus/test'
import type { Graph, GraphEdge, GraphNode } from '@wada-wada/graph'
import { describe as describeApp } from '../../src/agent/describe.ts'
import { snapshot } from '../../src/agent/snapshot.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const code = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

const node = (id: string, type: string, line?: number): GraphNode => ({
  id,
  key: id,
  type,
  source: line
    ? { file: 'index.js', start: 0, end: 1, line, kind: 'new', literals: [] }
    : undefined,
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: type === 'OscillatorNode' ? { frequency: { calls: {}, sources: [] } } : {},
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
  total: 1,
})

function make(extra: GraphNode[] = []) {
  const session = new Session()
  session.ready = true
  const graph: Graph = {
    nodes: [
      node('osc', 'OscillatorNode', 2),
      node('destination', 'AudioDestinationNode'),
      ...extra,
    ],
    edges: [edge('osc', 'destination')],
  }
  session.graph = graph
  return new Workspace(session, code)
}

test('a snapshot has the text, the nodes and the cables', () => {
  const w = make()
  const result = snapshot(w)
  if (!result.ok) throw new Error(result.error.message)
  expect(result.document).toBe(code)
  expect(result.nodes.map((n) => n.id)).toEqual(['osc', 'destination'])
  expect(result.nodes[0]).toMatchObject({ type: 'OscillatorNode', line: 2, muted: false })
  expect(result.edges).toEqual([
    { id: 'osc>destination', from: 'osc', to: 'destination', kind: 'audio' },
  ])
  expect(result.run).toEqual({ playing: false, ready: true, pending: false })
})

test('the values of parameters are those of the code, or of what plays', () => {
  const w = make()
  const result = snapshot(w)
  expect(result.ok && result.nodes[0]!.params).toEqual({})
  w.session.live = {
    osc: {
      created: 1,
      started: 1,
      ended: 0,
      params: { frequency: { value: 440, default: 440 } },
      settings: { type: { value: 'sine' } },
    },
  }
  const playing = snapshot(w)
  expect(playing.ok && playing.nodes[0]).toMatchObject({
    params: { frequency: 440 },
    props: { type: 'sine' },
  })
})

test('the place of a node is the one that the metadata block gives', () => {
  const w = make()
  w.apply({ type: 'place', cells: { osc: [2, 3] } })
  const result = snapshot(w)
  expect(result.ok && result.nodes[0]!.position).toEqual([2, 3])
  expect(result.ok && result.nodes[1]!.position).toBeUndefined()
})

test('a long graph is cut, and the snapshot says how much is left', () => {
  const w = make([node('a', 'GainNode'), node('b', 'GainNode'), node('c', 'GainNode')])
  const result = snapshot(w, 2)
  expect(result.ok && result.nodes).toHaveLength(2)
  expect(result.ok && result.more).toBe(3)
})

test('the description has the file format and a schema for each tool', () => {
  const result = describeApp(make())
  if (!result.ok) throw new Error(result.error.message)
  // the format is told in sections, and only the intro is sent unasked
  expect(result.formatIntro).toContain('# File format')
  expect(result).not.toHaveProperty('format')
  expect(result.actions.map((a) => a.name)).toEqual([
    'describe',
    'snapshot',
    'act',
    'query',
    'observe',
    'check',
  ])
  for (const action of result.actions) expect(action.input.type).toBe('object')
  // the steps of `act` are told apart from the tools
  expect(result.steps.map((s) => s.properties.action.const)).toContain('setParam')
  expect(result.steps.map((s) => s.properties.action.const)).toContain('run')
  expect(result.capabilities).toEqual({
    playing: false,
    midi: expect.any(Boolean),
    // Chrome, where the tests run, can make a context without an output
    silentRuns: true,
  })
})

test('once stopped, the values are those of the code and not the last that played', () => {
  const w = make()
  // what played before the stop
  w.session.live = {
    osc: {
      created: 1,
      started: 1,
      ended: 0,
      params: { frequency: { value: 440, default: 440 }, width: { value: 1, default: 0 } },
      settings: {},
    },
  }
  w.session.graph = {
    ...w.session.graph,
    nodes: w.session.graph.nodes.map((n) =>
      n.id === 'osc' ? { ...n, params: { ...n.params, width: { calls: {}, sources: [] } } } : n,
    ),
  }
  w.code = `${code}osc.width.value = 0.3;\n`
  const stopped = snapshot(w)
  // a param that the code writes: its value; one that nothing writes: what the warm-up found
  expect(stopped.ok && stopped.nodes[0]!.params).toEqual({ frequency: 440, width: 0.3 })
  w.session.playing = true
  const playing = snapshot(w)
  expect(playing.ok && playing.nodes[0]!.params).toEqual({ frequency: 440, width: 1 })
})

test('a node made inside a composite says which, and the composite lists its members', () => {
  const w = make([
    { ...node('inner', 'GainNode'), within: 'comp' },
    { ...node('comp', 'ConstantSourceNode'), members: ['inner'] },
  ])
  const result = snapshot(w)
  expect(result.ok && result.nodes.find((n) => n.id === 'inner')).toMatchObject({ within: 'comp' })
  expect(result.ok && result.nodes.find((n) => n.id === 'comp')).toMatchObject({
    members: ['inner'],
  })
})

test('with the nodes made of others folded, places are those of the folded view, and the members are hidden', () => {
  const w = make([
    { ...node('inner', 'GainNode'), within: 'comp' },
    node('comp', 'ConstantSourceNode'),
  ])
  w.apply({ type: 'place', cells: { osc: [2, 3], inner: [1, 0] } })
  const open = snapshot(w)
  expect(open.ok && open.view).toEqual({ collapsed: false })
  expect(open.ok && open.nodes.find((n) => n.id === 'osc')!.position).toEqual([2, 3])
  expect(open.ok && open.nodes.find((n) => n.id === 'inner')!.hidden).toBeUndefined()

  w.folded = true
  // the places of the folded view are another set: written with the next place
  w.apply({ type: 'place', cells: { osc: [5, 5] } })
  const folded = snapshot(w)
  expect(folded.ok && folded.view).toEqual({ collapsed: true })
  expect(folded.ok && folded.nodes.find((n) => n.id === 'osc')!.position).toEqual([5, 5])
  expect(folded.ok && folded.nodes.find((n) => n.id === 'inner')!.hidden).toBe(true)
  // a node that the folded view has no place for yet keeps its place of the open one
  const comp = folded.ok && folded.nodes.find((n) => n.id === 'comp')!
  expect(comp && comp.hidden).toBeUndefined()
})

test('a snapshot without the document says how many lines it has', () => {
  const w = make()
  const full = snapshot(w)
  const light = snapshot(w, undefined, false)
  expect(full.ok && full.lines).toBe(4)
  expect(light.ok && light.lines).toBe(4)
  expect(light.ok && light.document).toBeUndefined()
  expect(full.ok && full.document).toBe(code)
})

test('the format is in sections: an index of them, and the text of those that are asked for', () => {
  const w = make()
  const all = describeApp(w)
  if (!all.ok) throw new Error('describe failed')
  const names = all.sections.map((s) => s.name)
  expect(names).toEqual(
    expect.arrayContaining(['formatIntro', 'formatMultiple', 'formatComposites', 'formatLayout']),
  )
  // a section is not sent unless it is asked for
  expect(all).not.toHaveProperty('formatComposites')
  expect(all.sections.every((s) => s.chars > 0 && s.title)).toBe(true)

  const some = describeApp(w, ['formatComposites', 'formatLayout'])
  if (!some.ok) throw new Error('describe failed')
  expect(some.formatComposites).toContain('CompositeSource')
  expect(some.formatLayout).toContain('/* @wada')
  expect(some).not.toHaveProperty('formatMultiple')
})

test('a section that does not exist is refused, with the names that do', () => {
  const missing = describeApp(make(), ['formatNothing'])
  expect(!missing.ok && missing.error.code).toBe('unknown')
  expect(!missing.ok && missing.error.hint).toContain('formatComposites')
})

test('the sections together are the whole of the file format', () => {
  const w = make()
  const index = describeApp(w)
  if (!index.ok) throw new Error('describe failed')
  const every = describeApp(
    w,
    index.sections.map((s) => s.name),
  ) as unknown as Record<string, string>
  const joined = index.sections.map((s) => every[s.name]).join('\n')
  // nothing of it is lost, whatever the way it is cut
  for (const heading of ['## Code', '## Imports', '## Several files in one', '### Rules'])
    expect(joined).toContain(heading)
})

test('the format is cut into many sections, the table of keys whole being the longest', () => {
  const index = describeApp(make())
  if (!index.ok) throw new Error('describe failed')
  expect(index.sections.length).toBeGreaterThanOrEqual(10)
  const longest = index.sections.toSorted((a, b) => b.chars - a.chars)[0]!
  expect(longest.name).toBe('formatKeys')
  // the others are short enough for a few reads
  expect(index.sections.filter((s) => s.chars > 3500).map((s) => s.name)).toEqual(['formatKeys'])
  expect(index.sections.map((s) => s.name)).toEqual(
    expect.arrayContaining(['formatKeys', 'formatRouting', 'formatRules']),
  )
})
