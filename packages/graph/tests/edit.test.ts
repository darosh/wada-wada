// Edits on small documents. The graphs are written by hand: the nodes and cables
// the sandbox would report.
import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  isMetaEdit,
  paramEditing,
  propEditing,
  readMeta,
  type Edit,
  type Graph,
  type SourceSite,
  removalReason,
  lastWrittenValue,
  wiringReason,
  COMPOSITE_FX,
  COMPOSITE_SOURCE,
} from '../src/index.ts'
import { parseProgram } from '../src/program.ts'

/** The site of a piece of the code, which must be there. */
const site = (code: string, piece: string, variable?: string): SourceSite => {
  const start = code.indexOf(piece)
  if (start < 0) throw new Error(`no ${piece}`)
  const line = code.slice(0, start).split('\n').length
  const end = start + piece.length
  return { file: 'index.js', start, end, line, kind: 'call', variable, literals: [] }
}

const creationOf = (code: string, id: string, creation: string): SourceSite => {
  const declaration = site(code, `const ${id} = ${creation}`, id)
  return { ...declaration, start: declaration.end - creation.length }
}

/** Nodes by variable and how they are made, cables by the `connect` that made them. */
function graphOf(
  code: string,
  nodes: Record<string, string>,
  edges: [from: string, to: string, call: string][] = [],
): Graph {
  return {
    nodes: Object.entries(nodes).map(([id, creation]) => ({
      id,
      key: id,
      type: /new (\w+)/.exec(creation)?.[1] ?? 'GainNode',
      source: creationOf(code, id, creation),
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    })),
    edges: edges.map(([from, to, call]) => ({
      id: `${from}>${to}`,
      from,
      to,
      kind: 'audio',
      output: 0,
      input: 0,
      sources: [site(code, call)],
      live: 1,
      total: 1,
    })),
  }
}

const edit = (code: string, graph: Graph, command: Edit) =>
  applyChanges(code, editChanges(code, graph, command))

const setType = (node: string): Edit => ({ type: 'setProp', node, prop: 'type', value: 'sine' })

const code = `const ctx = new AudioContext();
const a = new GainNode(ctx, { gain: 1-0.5 });
const b = new GainNode(ctx, { gain: -2 });
a.connect(b); // first
a.connect(ctx.destination).connect(b);
`
const graph = graphOf(
  code,
  { a: 'new GainNode(ctx, { gain: 1-0.5 })', b: 'new GainNode(ctx, { gain: -2 })' },
  [['a', 'b', 'a.connect(b)']],
)

test('a negative number stays valid next to a minus', () => {
  const [one, half] = paramEditing(code, graph, 'a', 'gain').inputs
  expect([one!.value, half!.value]).toEqual([1, 0.5])
  expect(edit(code, graph, { type: 'set', field: half!, value: -3 })).toContain('gain: 1-(-3)')
  const { main } = paramEditing(code, graph, 'b', 'gain')
  expect(edit(code, graph, { type: 'set', field: main!, value: 4 })).toContain('gain: 4 }')
})

test("a new node gets a name that no variable has, property names don't count", () => {
  const add: Edit = { type: 'add', nodeType: 'GainNode' }
  const first = edit(code, graph, add)
  expect(first).toBe(`${code}\nconst gain = new GainNode(ctx);\n`)
  expect(edit(first, graph, add)).toContain('const gain2 = new GainNode(ctx);')
})

test('a node that needs options gets them', () => {
  expect(edit(code, graph, { type: 'add', nodeType: 'IIRFilterNode' })).toContain(
    'const iir = new IIRFilterNode(ctx, { feedforward: [1], feedback: [1] });',
  )
  expect(edit(code, graph, { type: 'add', nodeType: 'PannerNode' })).toContain(
    'const spatial = new PannerNode(ctx);',
  )
})

test('a connection goes after the others of the two nodes', () => {
  const source = code.replace('a.connect(ctx.destination).connect(b);\n', '')
  const next = edit(
    source,
    graphOf(source, {
      a: 'new GainNode(ctx, { gain: 1-0.5 })',
      b: 'new GainNode(ctx, { gain: -2 })',
    }),
    {
      type: 'connect',
      from: 'b',
      to: 'a',
    },
  )
  expect(next).toBe(`${source}b.connect(a);\n`)
})

test('removing keeps the comment of the line, and says what keeps a node', () => {
  const next = edit(code, graph, { type: 'disconnect', edge: 'a>b' })
  expect(next).toBe(code.replace('a.connect(b);', ''))
  const removal: Edit = { type: 'delete', node: 'a' }
  const kept = `${code}const play = () => a.gain;\n`
  expect(() => edit(kept, graph, removal)).toThrow('also used on line 6')
  expect(removalReason(kept, graph, removal)).toContain('also used on line 6')
  expect(removalReason(code, graph, { type: 'disconnect', edge: 'a>b' })).toBeUndefined()
})

test('a chain of connections is taken apart', () => {
  const source = `const ctx = new AudioContext();
const a = new GainNode(ctx);
const b = new GainNode(ctx);
const c = new GainNode(ctx);
a.connect(b).connect(c).connect(ctx.destination); // out
`
  const made = 'new GainNode(ctx)'
  const on = graphOf(source, { a: made, b: made, c: made }, [
    ['a', 'b', 'a.connect(b)'],
    ['b', 'c', 'a.connect(b).connect(c)'],
    ['c', 'destination', 'a.connect(b).connect(c).connect(ctx.destination)'],
  ])
  const line = 'a.connect(b).connect(c).connect(ctx.destination);'
  const cut = (id: string) => edit(source, on, { type: 'disconnect', edge: id })
  expect(cut('a>b')).toBe(source.replace(line, 'b.connect(c).connect(ctx.destination);'))
  expect(cut('b>c')).toBe(source.replace(line, 'a.connect(b);\nc.connect(ctx.destination);'))
  expect(cut('c>destination')).toBe(source.replace(line, 'a.connect(b).connect(c);'))
  expect(edit(source, on, { type: 'delete', node: 'b' })).toBe(
    source
      .replace('const b = new GainNode(ctx);\n', '')
      .replace(line, 'c.connect(ctx.destination);'),
  )
})

test('a chain making a node on the way stays as it is', () => {
  const source = `const a = new GainNode(ctx);
a.connect(new GainNode(ctx)).connect(ctx.destination);
`
  const on = graphOf(source, { a: 'new GainNode(ctx)' })
  expect(removalReason(source, on, { type: 'delete', node: 'a' })).toContain('also used on line 2')
})

test('deleting a node also takes it out of the metadata block', () => {
  const block = `/* @wada
{
  "nodes": {
    "a": {"x":1,"y":2},
    "b": {"x":3,"y":4}
  },
  "groups": {
    "both": {"members":["a","b"]}
  }
}
*/
`
  const source = `const ctx = new AudioContext();
const a = new GainNode(ctx);
const b = new GainNode(ctx);
a.connect(b);

${block}`
  const on = graphOf(source, { a: 'new GainNode(ctx)', b: 'new GainNode(ctx)' })
  const next = edit(source, on, { type: 'delete', node: 'b' })
  expect(next.startsWith('const ctx = new AudioContext();\nconst a = new GainNode(ctx);\n\n')).toBe(
    true,
  )
  expect(readMeta(next).meta).toEqual({
    nodes: { a: { x: 1, y: 2 } },
    groups: { both: { members: ['a'] } },
  })
})

test('placing writes cells, merges them, and a deleted node loses its one', () => {
  const source = `const ctx = new AudioContext();
const a = new GainNode(ctx);
const b = new GainNode(ctx);
`
  const on = graphOf(source, { a: 'new GainNode(ctx)', b: 'new GainNode(ctx)' })
  const first = edit(source, on, { type: 'place', cells: { a: [1, 0] } })
  expect(readMeta(first).meta).toEqual({ cells: { a: [1, 0] } })
  expect(first).not.toContain('@wada debug')
  const second = edit(first, on, { type: 'place', cells: { b: [2, -1] } })
  expect(readMeta(second).meta!.cells).toEqual({ a: [1, 0], b: [2, -1] })
  // a node that is only listed in the cells
  const next = edit(second, on, { type: 'delete', node: 'b' })
  expect(readMeta(next).meta!.cells).toEqual({ a: [1, 0] })
  expect(isMetaEdit({ type: 'place', cells: {} })).toBe(true)
})

test('placing while collapsed writes `collapsed`, and nothing places cells', () => {
  const source = `const ctx = new AudioContext();
const a = new GainNode(ctx);
const b = new GainNode(ctx);
`
  const on = graphOf(source, { a: 'new GainNode(ctx)', b: 'new GainNode(ctx)' })
  const cells = edit(source, on, { type: 'place', cells: { a: [1, 0], b: [2, 0] } })
  const first = edit(cells, on, { type: 'place', cells: { a: [0, 1] }, collapsed: true })
  expect(readMeta(first).meta).toEqual({
    cells: { a: [1, 0], b: [2, 0] },
    collapsed: { a: [0, 1] },
  })
  const second = edit(first, on, { type: 'place', cells: { b: [3, 0] }, collapsed: true })
  expect(readMeta(second).meta!.collapsed).toEqual({ a: [0, 1], b: [3, 0] })
  // none to place is to forget: only those of the view that it is for
  const reset = edit(second, on, { type: 'place', cells: {}, collapsed: true })
  expect(readMeta(reset).meta).toEqual({ cells: { a: [1, 0], b: [2, 0] } })
  expect(readMeta(edit(second, on, { type: 'place', cells: {} })).meta!.cells).toBeUndefined()
  // a deleted node leaves both
  const gone = readMeta(edit(second, on, { type: 'delete', node: 'b' })).meta!
  expect(gone.cells).toEqual({ a: [1, 0] })
  expect(gone.collapsed).toEqual({ a: [0, 1] })
  expect(readMeta(`${source}/* @wada\n{"collapsed":{"a":[1]}}\n*/\n`).error).toContain('collapsed')
})

test("nodes sharing their line can't have a parameter edited", () => {
  const code = `const amp = new GainNode(ctx, { gain: 0.5 });`
  const graph = graphOf(code, { amp: 'new GainNode(ctx, { gain: 0.5 })' })
  expect(paramEditing(code, graph, 'amp', 'gain').main?.value).toBe(0.5)

  graph.nodes.push({ ...graph.nodes[0]!, id: 'amp#2', key: 'amp#2' })
  const editing = paramEditing(code, graph, 'amp#2', 'gain')
  expect(editing).toMatchObject({ reason: 'one of 2 nodes made by this line', live: false })
  expect(editing.main).toBeUndefined()
})

test('a property is rewritten where it is set, or gets a line', () => {
  const source = `const ctx = new AudioContext();
const a = new OscillatorNode(ctx, { type: 'square' });
const b = new OscillatorNode(ctx);
b.type = pick();
const c = new AudioBufferSourceNode(ctx);
`
  const nodes = graphOf(source, {
    a: "new OscillatorNode(ctx, { type: 'square' })",
    b: 'new OscillatorNode(ctx)',
    c: 'new AudioBufferSourceNode(ctx)',
  })
  nodes.nodes[1]!.props.type = [site(source, 'b.type = pick()')]

  expect(edit(source, nodes, setType('a'))).toContain("type: 'sine' });")
  expect(() => editChanges(source, nodes, setType('b'))).toThrow('computed')
  expect(propEditing(source, nodes, 'c', 'loop').addable).toBe(true)
  expect(edit(source, nodes, { type: 'setProp', node: 'c', prop: 'loop', value: true })).toContain(
    'const c = new AudioBufferSourceNode(ctx);\nc.loop = true;',
  )
})

const into = (from: string, to: string, param?: string): Edit => ({
  type: 'connect',
  from,
  to,
  param,
})

test('nodes made in a function are connected there, and not across functions', () => {
  const source = `const ctx = new AudioContext();
const bus = new GainNode(ctx);
function voice() {
  const osc = new OscillatorNode(ctx);
  const env = new GainNode(ctx);
  osc.connect(env);
  return env;
}
function other() {
  const lfo = new OscillatorNode(ctx);
  return lfo;
}
`
  const nodes = graphOf(source, {
    bus: 'new GainNode(ctx)',
    osc: 'new OscillatorNode(ctx)',
    env: 'new GainNode(ctx)',
    lfo: 'new OscillatorNode(ctx)',
  })
  // to something at the top level, after the other connections of the node
  expect(edit(source, nodes, into('env', 'bus'))).toContain(
    '  osc.connect(env);\n  env.connect(bus);',
  )
  // a parameter of one that is made in the same function
  expect(edit(source, nodes, into('osc', 'env', 'gain'))).toContain('  osc.connect(env.gain);')
  expect(() => edit(source, nodes, into('lfo', 'env'))).toThrow('different functions')
  expect(wiringReason(source, nodes, 'env')).toBeUndefined()
})

test('a channel count is written into the constructor, or the call that makes the node', () => {
  const source = [
    'const ctx = new AudioContext();',
    'const a = new ChannelSplitterNode(ctx);',
    'const b = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });',
    'const c = new ChannelMergerNode(ctx, {});',
    'const d = new ChannelMergerNode(ctx, { channelCount: 1 });',
    'const e = ctx.createChannelSplitter(4);',
    'const f = ctx.createChannelSplitter();',
  ].join('\n')
  const nodes = graphOf(source, {
    a: 'new ChannelSplitterNode(ctx)',
    b: 'new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })',
    c: 'new ChannelMergerNode(ctx, {})',
    d: 'new ChannelMergerNode(ctx, { channelCount: 1 })',
    e: 'ctx.createChannelSplitter(4)',
    f: 'ctx.createChannelSplitter()',
  })
  nodes.nodes[4]!.type = nodes.nodes[5]!.type = 'ChannelSplitterNode'
  const set = (node: string, prop: string, value: number) =>
    edit(source, nodes, { type: 'setProp', node, prop, value })
  expect(set('a', 'numberOfOutputs', 3)).toContain(
    'new ChannelSplitterNode(ctx, { numberOfOutputs: 3 });',
  )
  expect(set('b', 'numberOfOutputs', 5)).toContain('{ numberOfOutputs: 5 }')
  expect(set('c', 'numberOfInputs', 3)).toContain(
    'new ChannelMergerNode(ctx, { numberOfInputs: 3 });',
  )
  expect(set('d', 'numberOfInputs', 3)).toContain('{ numberOfInputs: 3, channelCount: 1 }')
  expect(set('e', 'numberOfOutputs', 8)).toContain('ctx.createChannelSplitter(8);')
  expect(set('f', 'numberOfOutputs', 8)).toContain('ctx.createChannelSplitter(8);')
  // never to try on what plays
  expect(propEditing(source, nodes, 'b', 'numberOfOutputs').live).toBe(false)
})

test('the channel count of a stream out is written as a line after the node', () => {
  const source = [
    'const ctx = new AudioContext();',
    'const a = new MediaStreamAudioDestinationNode(ctx);',
    'const b = ctx.createMediaStreamDestination();',
  ].join('\n')
  const nodes = graphOf(source, {
    a: 'new MediaStreamAudioDestinationNode(ctx)',
    b: 'ctx.createMediaStreamDestination()',
  })
  for (const node of nodes.nodes) node.type = 'MediaStreamAudioDestinationNode'
  const set = (node: string) =>
    edit(source, nodes, { type: 'setProp', node, prop: 'channelCount', value: 1 })
  expect(set('a')).toContain(
    'const a = new MediaStreamAudioDestinationNode(ctx);\na.channelCount = 1;',
  )
  expect(set('b')).toContain('const b = ctx.createMediaStreamDestination();\nb.channelCount = 1;')
})

test('adding a composite writes a class that extends a node, and one of it', () => {
  const source = `const ctx = new AudioContext();
const compositeFX = 1;
class CompositeFX {}
`
  const done = edit(source, graphOf(source, {}), { type: 'add', nodeType: COMPOSITE_FX })
  expect(done).toContain('class CompositeFX2 extends GainNode {')
  expect(done).toContain('const compositeFX2 = new CompositeFX2(ctx);')
  // the code is whole: it only has to parse
  expect(() => parseProgram(done)).not.toThrow()
})

test('a composite source extends a source, so it has an output and no input', () => {
  const source = `const ctx = new AudioContext();\n`
  const done = edit(source, graphOf(source, {}), { type: 'add', nodeType: COMPOSITE_SOURCE })
  expect(done).toContain('class CompositeSource extends ConstantSourceNode {')
  expect(done).toContain('const compositeSource = new CompositeSource(ctx);')
  expect(() => parseProgram(done)).not.toThrow()
})

test('nodes that need more than a constructor are added as a few lines that parse', () => {
  const source = `const ctx = new AudioContext();\nconst worklet = 1;\n`
  const types = [
    'AudioBufferSourceNode',
    'MediaStreamAudioDestinationNode',
    'MediaStreamAudioSourceNode',
    'MediaElementAudioSourceNode',
    'AudioWorkletNode',
    'Jig',
    'Wam',
  ] as const
  for (const nodeType of types) {
    const done = edit(source, graphOf(source, {}), { type: 'add', nodeType })
    expect(() => parseProgram(done), nodeType).not.toThrow()
    expect(done.startsWith(source.trimEnd()), nodeType).toBe(true)
  }
  const worklet = edit(source, graphOf(source, {}), { type: 'add', nodeType: 'AudioWorkletNode' })
  // the name is free: the processor is registered under it
  expect(worklet).toContain("registerProcessor('worklet2'")
  expect(worklet).toContain("const worklet2 = new AudioWorkletNode(ctx, 'worklet2');")
  const stream = edit(source, graphOf(source, {}), {
    type: 'add',
    nodeType: 'MediaStreamAudioSourceNode',
  })
  expect(stream).toContain('const microphone = new MediaStreamAudioSourceNode(ctx, {')
  // a Jig and a module are comments: nothing is made until the user takes the slashes away
  const jig = edit(source, graphOf(source, {}), { type: 'add', nodeType: 'Jig' })
  expect(jig).toContain('// const jig = await loadJig(ctx,')
  expect(jig).not.toMatch(/^const jig/m)
})

test('a value added to a param the graph does not know is changed in place, not added again', () => {
  // a param of a composite is not one of the node, so no earlier write of it is found
  const source = `const ctx = new AudioContext();
const comp = new GainNode(ctx);
comp.connect(ctx.destination);
`
  const known = graphOf(source, { comp: 'new GainNode(ctx)' })
  const once = edit(source, known, { type: 'setParam', node: 'comp', param: 'width', value: 1 })
  expect(once).toContain('comp.width.value = 1;')
  const twice = edit(once, known, { type: 'setParam', node: 'comp', param: 'width', value: 0.3 })
  expect(twice.match(/comp\.width\.value/g)).toHaveLength(1)
  expect(twice).toContain('comp.width.value = 0.3;')
  // another param is another line
  const other = edit(twice, known, { type: 'setParam', node: 'comp', param: 'detune', value: 20 })
  expect(other).toContain('comp.width.value = 0.3;')
  expect(other).toContain('comp.detune.value = 20;')
})

test('the value that an edit wrote for a param can be read back from the text', () => {
  const source = `const comp = new GainNode(ctx);
comp.width.value = 0.8;
comp.width.value = 0.3;
comp.detune.value = -2.5;
`
  expect(lastWrittenValue(source, 'comp', 'width')).toBe(0.3)
  expect(lastWrittenValue(source, 'comp', 'detune')).toBe(-2.5)
  expect(lastWrittenValue(source, 'comp', 'drift')).toBeUndefined()
  expect(lastWrittenValue(source, 'other', 'width')).toBeUndefined()
})

const modeOf = (value: string): Edit => ({ type: 'setProp', node: 'scope', prop: 'mode', value })

test('the mode of an analyser is kept in the @wada block, spectrum only', () => {
  const code = 'const ctx = new AudioContext()\nconst scope = new AnalyserNode(ctx)\n'
  const graph = graphOf(code, { scope: 'new AnalyserNode(ctx)' })
  const spectrum = applyChanges(code, editChanges(code, graph, modeOf('spectrum')))
  expect(readMeta(spectrum).meta?.analysers).toEqual({ scope: { mode: 'spectrum' } })
  expect(spectrum.startsWith(code)).toBe(true)
  const wave = applyChanges(spectrum, editChanges(spectrum, graph, modeOf('wave')))
  expect(readMeta(wave).meta?.analysers).toBeUndefined()
  expect(() => editChanges(code, graph, modeOf('x'))).toThrow(/wave or a spectrum/)
  // the node goes with its entry
  const gone = applyChanges(
    spectrum,
    editChanges(spectrum, graph, { type: 'delete', node: 'scope' }),
  )
  expect(readMeta(gone).meta?.analysers).toBeUndefined()
})
