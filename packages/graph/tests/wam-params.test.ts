import { expect, test } from 'vite-plus/test'
import { buildGraph, editChanges, paramEditing, type Report } from '../src/index.ts'

const CODE = 'const wam = new Whatever()\n'
const report = {
  contexts: [{}],
  nodes: [
    {
      key: 'w',
      type: 'AbuelaNode',
      bases: ['AbuelaNode', 'WamNode', 'AudioWorkletNode'],
      created: 1,
      collected: 0,
      started: 0,
      ended: 0,
      params: {},
      props: {},
    },
  ],
  edges: [],
  reached: [],
} as unknown as Report

test('a parameter of a module is set live, and the text has nothing to change', () => {
  const graph = buildGraph(report, [])
  const id = graph.nodes.find((n) => n.type === 'AbuelaNode')!.id
  expect(paramEditing(CODE, graph, id, 'gain')).toEqual({ inputs: [], live: true })
  expect(
    editChanges(CODE, graph, { type: 'setParam', node: id, param: 'gain', value: 0.2 }),
  ).toEqual([])
})

// ---- the state of a module, written in the code that makes it

const SITE_CODE = `const ctx = new AudioContext()\nconst abuela = await Abuela.createInstance(groupId, ctx)\n`
const sited = (code: string, call: string) => {
  const start = code.indexOf(call)
  const sites = [{ kind: 'call', start, end: start + call.length, literals: [] }]
  const withSite = {
    ...report,
    nodes: [{ ...report.nodes[0]!, site: 0 }],
  } as unknown as Report
  return buildGraph(withSite, sites as never)
}
const applyAll = (code: string, changes: { from: number; to: number; insert: string }[]) =>
  [...changes]
    .toSorted((a, b) => b.from - a.from)
    .reduce((text, c) => text.slice(0, c.from) + c.insert + text.slice(c.to), code)

test('the state of a module is written after the statement that makes it', () => {
  const graph = sited(SITE_CODE, 'Abuela.createInstance(groupId, ctx)')
  const id = graph.nodes[0]!.id
  const state = { parameterValues: { drift: { id: 'drift', value: 0.5, normalized: false } } }
  const next = applyAll(
    SITE_CODE,
    editChanges(SITE_CODE, graph, { type: 'setState', node: id, state }),
  )
  expect(next).toContain(
    'const abuela = await Abuela.createInstance(groupId, ctx)\nawait abuela.audioNode.setState({',
  )
  // one parameter takes a line, not five
  expect(next).toContain('"drift": { "id": "drift", "value": 0.5, "normalized": false }')
  expect(next.startsWith('const ctx')).toBe(true)
})

test('a state that is there is replaced, once, whatever is in it', () => {
  const code = `const abuela = await Abuela.createInstance(groupId, ctx)\nawait abuela.audioNode.setState({ old: 1 })\nconst out = 1\n`
  const graph = sited(code, 'Abuela.createInstance(groupId, ctx)')
  const id = graph.nodes[0]!.id
  const next = applyAll(
    code,
    editChanges(code, graph, { type: 'setState', node: id, state: { n: 2 } }),
  )
  expect(next).not.toContain('old')
  expect(next.match(/setState/g)).toHaveLength(1)
  expect(next).toContain('"n": 2')
  expect(next.endsWith('const out = 1\n')).toBe(true)
})

test('a module that is not made as a declaration has no place for a state', () => {
  const code = `Abuela.createInstance(groupId, ctx)\n`
  const graph = sited(code, 'Abuela.createInstance(groupId, ctx)')
  const id = graph.nodes[0]!.id
  expect(() => editChanges(code, graph, { type: 'setState', node: id, state: {} })).toThrow(
    /const name/,
  )
})

test('a node that is no module, or has no source, takes no state', () => {
  const graph = buildGraph(report, [])
  const id = graph.nodes[0]!.id
  expect(() => editChanges(CODE, graph, { type: 'setState', node: id, state: {} })).toThrow(
    /not a module/,
  )
})

test('the state of a Jig is written in the options of loadJig, which is where a plugin is given it', () => {
  const state = { values: { mix: 40 }, state: { sample: { $bytes: 'AQL/' } } }
  const write = (code: string, call: string) => {
    const graph = sited(code, call)
    return applyAll(
      code,
      editChanges(code, graph, { type: 'setState', node: graph.nodes[0]!.id, state }),
    )
  }
  // no options: they are made
  const call = "loadJig(ctx, 'https://example.org/p/')"
  const bare = write(`const ctx = new AudioContext()\nconst delay = await ${call}\n`, call)
  expect(bare).toContain(`loadJig(ctx, 'https://example.org/p/', { state: {`)
  expect(bare).toContain('"values": { "mix": 40 }')
  expect(bare).not.toContain('setState')
  // options without a state: one is added after what is there
  const options = "loadJig(ctx, 'https://example.org/p/', { tempo: 100 })"
  const added = write(`const delay = await ${options}\n`, options)
  expect(added).toContain('{ tempo: 100, state: {')
  // a state that is there is replaced, and what is around it stays
  const old =
    "loadJig(ctx, 'https://example.org/p/', { state: { values: { mix: 1 } }, tempo: 100 })"
  const replaced = write(`const delay = await ${old}\n`, old)
  expect(replaced).not.toContain('"mix": 1 ')
  expect(replaced.match(/state:/g)).toHaveLength(1)
  expect(replaced).toContain('tempo: 100 })')
  // empty options
  const empty = "loadJig(ctx, 'https://example.org/p/', {})"
  expect(write(`const delay = await ${empty}\n`, empty)).toContain('{ state: {')
})
