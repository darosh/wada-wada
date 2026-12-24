import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  forgetInfos,
  infoId,
  infoNodes,
  infosIn,
  infosOf,
  isMetaEdit,
  readMeta,
  stripMeta,
  withEvents,
  withTipCables,
  type Edit,
  type Graph,
} from '../src/index.ts'

test('a tagged console.info is found, with where its parentheses are', () => {
  const code = '/** @info a */ console.info("x")'
  const [found, ...rest] = infosIn(code)
  expect(rest).toEqual([])
  expect(found).toMatchObject({ id: 'a', line: 1, start: 0, end: code.length })
  expect(code[found!.open - 1]).toBe('(')
  expect(code[found!.close]).toBe(')')
})

test('a tagged call inside a function and a loop is found', () => {
  const code = 'function f() {\n  for (;;) {\n    /** @info b */\n    console.info(1)\n  }\n}'
  expect(infosIn(code)).toMatchObject([{ id: 'b', line: 4 }])
})

test('a tag without an id is the id info, as in examples/external-foley.js', () => {
  expect(infosIn('/** @info */\nconsole.info(1)').map((c) => c.id)).toEqual(['info'])
})

test('two calls with one id are two entries', () => {
  const code = '/** @info a */ console.info(1)\n/** @info a */ console.info(2)'
  expect(infosIn(code).map((c) => c.id)).toEqual(['a', 'a'])
})

test.each([
  '/** hello */ console.info(1)',
  '/** @info a b */ console.info(1)',
  '/** @info a */ console.log(1)',
  '/** @info a */ foo()',
  '/* info a */ console.info(1)',
  'console.info(1)',
])('%s is no info', (code) => {
  expect(infosIn(code)).toEqual([])
})

test('code that does not parse has no infos', () => {
  expect(infosOf('/** @info a */ console.info(')).toEqual([])
})

test('infosOf reads the index.js section and adds its offset', () => {
  const document = '/** @info a */ console.info("x")\n'
  expect(infosOf(document).map((c) => c.id)).toEqual(['a'])
})

// --- nodes and cables ---

const block = (infos: unknown) => `/* @wada\n{\n  "infos": ${JSON.stringify(infos)}\n}\n*/\n`

const tagged = `/** @info a */ console.info(1)
/** @info b */ console.info(2)
/** @info a */ console.info(3)
`

test('infoNodes makes one node per id, with the text it is given', () => {
  const nodes = infoNodes(tagged, { a: 'hello' })
  expect(nodes.map((n) => [n.id, n.type, n.event])).toEqual([
    ['info:a', 'Info', { kind: 'info', text: 'hello' }],
    ['info:b', 'Info', { kind: 'info', text: '' }],
  ])
  expect(infoId('a')).toBe('info:a')
  expect(nodes[0]!.source).toMatchObject({ line: 1 })
})

test('an infos entry without a tagged call makes no node', () => {
  expect(infoNodes(`console.info(1)\n${block({ zzz: {} })}`)).toEqual([])
})

const gain = { id: 'gain1', key: 'gain1', type: 'GainNode' } as never

test('the cables of an info go to the nodes there are', () => {
  const document = `${tagged}${block({ a: { to: ['gain1', 'gone'] } })}`
  const nodes = [...infoNodes(document), gain]
  const edges = withTipCables(document, nodes, [])
  expect(edges).toMatchObject([{ id: 'info:a>gain1', from: 'info:a', to: 'gain1', kind: 'tip' }])
})

test('the cable of an info needs the node of the info', () => {
  const document = `console.info(1)\n${block({ a: { to: ['gain1'] } })}`
  expect(withTipCables(document, [gain], [])).toEqual([])
})

test('infos that are not objects of nodes are refused', () => {
  for (const infos of [[], { a: 1 }, { a: { to: 'x' } }, { a: { to: [1] } }])
    expect(readMeta(block(infos)).error).toBeTruthy()
  expect(readMeta(block({ a: { to: ['x'] } })).error).toBeUndefined()
})

test('forgetInfos takes a node out of what infos are about', () => {
  const infos = { a: { to: ['x', 'y'] }, b: { to: ['x'] } }
  forgetInfos(infos, 'x')
  expect(infos).toEqual({ a: { to: ['y'] }, b: {} })
})

test('a deleted node is no longer what an info is about', () => {
  const code = `const ctx = new AudioContext()\nconst gain = new GainNode(ctx)\n${tagged}${block({ a: { to: ['gain', 'gone'] } })}`
  const gainNode = {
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
  const graph: Graph = withEvents({ nodes: [gainNode], edges: [] }, code)
  const next = applyChanges(code, editChanges(code, graph, { type: 'delete', node: 'gain' }))
  expect(readMeta(next).meta!.infos).toEqual({ a: { to: ['gone'] } })
})

// --- edits ---

const codeWithGain = `const ctx = new AudioContext()\nconst gain = new GainNode(ctx)\n${tagged}`
const gainAt = (code: string) => ({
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
})
const graphOf = (code: string): Graph => {
  const graph = withEvents({ nodes: [gainAt(code)], edges: [] }, code)
  const nodes = [...graph.nodes, ...infoNodes(code)]
  return { nodes, edges: withTipCables(code, nodes, graph.edges) }
}
const edited = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, graphOf(document), edit))
const infosOfMeta = (document: string) => readMeta(document).meta!.infos

test('a cable from an info to a node is put in the block, once', () => {
  const next = edited(codeWithGain, { type: 'connect', from: 'info:a', to: 'gain' })
  expect(infosOfMeta(next)).toEqual({ a: { to: ['gain'] } })
  expect(() => edited(next, { type: 'connect', from: 'info:a', to: 'gain' })).toThrow(
    'already connected',
  )
})

test('an info is connected to an info, and not to itself or from a node', () => {
  const both = `${tagged}${block({})}`.replace('console.info(2)', 'console.info(2)')
  expect(infosOfMeta(edited(both, { type: 'connect', from: 'info:a', to: 'info:b' }))).toEqual({
    a: { to: ['info:b'] },
  })
  expect(() => edited(both, { type: 'connect', from: 'info:a', to: 'info:a' })).toThrow()
  expect(() => edited(codeWithGain, { type: 'connect', from: 'gain', to: 'info:a' })).toThrow()
})

test('a tip is about an info, and the cable shows', () => {
  const code = `${tagged}/* @wada\n{"tips":{"t":{"text":"T"}}}\n*/\n`
  const next = edited(code, { type: 'connect', from: 'tip:t', to: 'info:a' })
  expect(readMeta(next).meta!.tips).toEqual({ t: { text: 'T', to: ['info:a'] } })
  expect(graphOf(next).edges.map((e) => e.id)).toContain('tip:t>info:a')
})

test('a cable of an info is taken away', () => {
  const connected = edited(codeWithGain, { type: 'connect', from: 'info:a', to: 'gain' })
  const next = edited(connected, { type: 'disconnect', edge: 'info:a>gain' })
  expect(infosOfMeta(next)).toEqual({ a: {} })
})

test('an info is placed in the block, and nothing else changes', () => {
  const next = edited(codeWithGain, { type: 'place', cells: { 'info:a': [2, 1] } })
  expect(readMeta(next).meta!.cells).toEqual({ 'info:a': [2, 1] })
  expect(stripMeta(next).trimEnd()).toBe(stripMeta(codeWithGain).trimEnd())
})

test('an info cannot be added from the menu', () => {
  expect(() => edited(codeWithGain, { type: 'add', nodeType: 'Info' })).toThrow()
})

test('deleting an info takes its tags out of the code, and leaves the calls', () => {
  const code = `const ctx = new AudioContext()\nconst gain = new GainNode(ctx)\n${tagged}${block({ a: { to: ['gain'] }, b: {} })}`
  const next = edited(code, { type: 'delete', node: 'info:a' })
  expect(stripMeta(next).trimEnd()).toBe(
    `const ctx = new AudioContext()\nconst gain = new GainNode(ctx)\nconsole.info(1)\n/** @info b */ console.info(2)\nconsole.info(3)`,
  )
  expect(readMeta(next).meta!.infos).toEqual({ b: {} })
  expect(infosOf(next).map((c) => c.id)).toEqual(['b'])
})

test('deleting an info with no tag in the code is refused', () => {
  expect(() => edited(codeWithGain, { type: 'delete', node: 'info:zzz' })).toThrow()
})

test('deleting an info changes the code, the other edits of an info only the block', () => {
  expect(isMetaEdit({ type: 'delete', node: 'info:a' })).toBe(false)
  expect(isMetaEdit({ type: 'delete', node: 'tip:a' })).toBe(true)
  expect(isMetaEdit({ type: 'connect', from: 'info:a', to: 'gain' })).toBe(true)
})
