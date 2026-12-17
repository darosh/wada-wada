// What an edit does to the document, apart from the app: the new text, what was added, and
// whether the new value can be applied to what is playing.
import { expect, test } from 'vite-plus/test'
import { emptyGraph, type Graph, type SourceSite } from '@wada-wada/graph'
import { applyEdit, isInMeta } from '../../src/apply.ts'

const base = 'const ctx = new AudioContext();\n'

const ok = (result: ReturnType<typeof applyEdit>) => {
  if (!result.ok) throw new Error(result.reason)
  return result
}

test('adding a node gives the new text and the id of the node', () => {
  const result = ok(applyEdit(base, emptyGraph(), { type: 'add', nodeType: 'GainNode' }))
  expect(result.next).toContain('new GainNode(ctx)')
  expect(result.added).toBe('gain')
  expect(result.ramped).toBe(false)
})

test('a node of the metadata block is known by its prefix', () => {
  const keyboard = ok(applyEdit(base, emptyGraph(), { type: 'add', nodeType: 'Keyboard' }))
  expect(keyboard.added).toMatch(/^keyboard:/)
  const instrument = ok(applyEdit(base, emptyGraph(), { type: 'add', nodeType: 'Instrument' }))
  expect(instrument.added).toMatch(/^instrument:/)
})

test('an edit that can not be made says why, and does not throw', () => {
  const result = applyEdit('const x = 1;\n', emptyGraph(), { type: 'add', nodeType: 'GainNode' })
  expect(result).toMatchObject({ ok: false })
  expect(!result.ok && result.reason).toContain('AudioContext')
})

test('the note of a pad is not applied to what is playing, a value not in the code is refused', () => {
  const withPad = ok(applyEdit(base, emptyGraph(), { type: 'add', nodeType: 'Pad' }))
  const padded = ok(
    applyEdit(withPad.next, emptyGraph(), {
      type: 'setParam',
      node: 'pad:pad',
      param: 'pitch',
      value: 40,
    }),
  )
  expect(padded.ramped).toBe(false)

  const code = `${base}const amp = new GainNode(ctx, { gain: 0.5 });\n`
  const start = code.indexOf('const amp')
  const site: SourceSite = {
    file: 'index.js',
    start,
    end: code.length - 1,
    line: 2,
    kind: 'new',
    variable: 'amp',
    literals: [],
  }
  const graph: Graph = {
    nodes: [
      {
        id: 'amp',
        key: 'amp',
        type: 'GainNode',
        source: { ...site, start: code.indexOf('new GainNode') },
        instances: { created: 1, alive: 1, started: 0, ended: 0 },
        params: {},
        props: {},
      },
    ],
    edges: [],
  }
  // a value that the code does not set is refused, with the reason
  const result = applyEdit(code, graph, { type: 'setParam', node: 'amp', param: 'gain', value: 1 })
  expect(result).toEqual({ ok: false, reason: 'not set by the code' })
})

test('only the nodes of the metadata block are told by their prefix', () => {
  for (const id of ['pad:a', 'keyboard:k', 'midi:m', 'midiout:o', 'monitor:x', 'tip:t'])
    expect(isInMeta(id)).toBe(true)
  for (const id of ['amp', 'instrument:play', 'clip:left']) expect(isInMeta(id)).toBe(false)
})
