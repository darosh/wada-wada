// Copying nodes as code and pasting it into another document.
import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  pasteSnippet,
  readMeta,
  snippetOf,
  type Graph,
  type SourceSite,
} from '../src/index.ts'

const siteOf = (code: string, piece: string): SourceSite => {
  const start = code.indexOf(piece)
  if (start < 0) throw new Error(`no ${piece}`)
  return { file: 'index.js', start, end: start + piece.length, line: 1, kind: 'new', literals: [] }
}

/** A graph of the `const x = new …` lines of a document. */
function graphOf(code: string): Graph {
  const nodes = [...code.matchAll(/^const (\w+) = (new (\w+)\(.*\));$/gm)].map(
    ([, id, creation, type]) => ({
      id: id!,
      key: id!,
      type: type!.startsWith('Audio') ? 'AudioDestinationNode' : type!,
      source: siteOf(code, creation!),
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    }),
  )
  return { nodes: nodes.filter((n) => n.id !== 'ctx'), edges: [] }
}

const example = `const ctx = new AudioContext();
const BASE = 220;
const osc = new OscillatorNode(ctx, { frequency: BASE });
const gain = new GainNode(ctx, { gain: 0.3 });
const other = new GainNode(ctx, { gain: 1 });
osc.start();
osc.connect(gain);
gain.connect(other);
gain.connect(ctx.destination);
`

test('a copy has the lines of the nodes and what is between them, and their cells', () => {
  const graph = graphOf(example)
  const { text, ids, skipped } = snippetOf(example, graph, ['osc', 'gain'], {
    osc: [2, 1],
    gain: [3, 1],
    other: [9, 9],
  })
  expect(ids).toEqual(['osc', 'gain'])
  expect(skipped).toEqual([])
  const code = text.slice(0, text.indexOf('/* @wada')).trimEnd() + '\n'
  expect(code).toBe(
    [
      'const BASE = 220;',
      'const osc = new OscillatorNode(ctx, { frequency: BASE });',
      'const gain = new GainNode(ctx, { gain: 0.3 });',
      'osc.start();',
      'osc.connect(gain);',
      '',
    ].join('\n'),
  )
  expect(readMeta(text).meta?.cells).toEqual({ osc: [2, 1], gain: [3, 1] })
})

test('a node that needs one that is not copied is left out, and says why', () => {
  const code = `const ctx = new AudioContext();
const a = new GainNode(ctx, {});
const b = new DelayNode(ctx, { delayTime: a.gain.value });
a.connect(b);
`
  const { ids, skipped } = snippetOf(code, graphOf(code), ['b'])
  expect(ids).toEqual([])
  expect(skipped).toEqual([{ id: 'b', why: 'a is not in it' }])
})

test('the connection to the output goes along when the output is selected', () => {
  const graph = graphOf(example)
  graph.nodes.push({
    id: 'ctx.destination',
    key: 'd',
    type: 'AudioDestinationNode',
    instances: { created: 1, alive: 1, started: 0, ended: 0 },
    params: {},
    props: {},
  })
  const without = snippetOf(example, graph, ['gain'])
  expect(without.text).not.toContain('destination')
  const withIt = snippetOf(example, graph, ['gain', 'ctx.destination'])
  expect(withIt.text).toContain('gain.connect(ctx.destination);')
})

test('a paste renames what the document has, and the context', () => {
  const into = `const audio = new AudioContext();
const gain = new GainNode(audio, { gain: 1 });
const BASE = 1;
`
  const copied = snippetOf(example, graphOf(example), ['osc', 'gain'], {
    osc: [4, 2],
    gain: [5, 2],
  })
  const pasted = pasteSnippet(into, copied.text)
  const result = applyChanges(into, pasted.changes)
  expect(result).toBe(`${into}
const BASE2 = 220;
const osc = new OscillatorNode(audio, { frequency: BASE2 });
const gain2 = new GainNode(audio, { gain: 0.3 });
osc.start();
osc.connect(gain2);
`)
  expect(pasted.ids).toEqual(['osc', 'gain2'])
  expect(pasted.cells).toEqual({ osc: [0, 0], gain2: [1, 0] })
})

test('code from an example with its own context pastes without it', () => {
  const into = `const audio = new AudioContext();\n`
  const text = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(ctx.destination);
osc.start(ctx.currentTime);
`
  const pasted = pasteSnippet(into, text)
  expect(applyChanges(into, pasted.changes)).toBe(`${into}
const osc = new OscillatorNode(audio);
osc.connect(audio.destination);
osc.start(audio.currentTime);
`)
  // no layout came with it: a row
  expect(pasted.cells).toEqual({ osc: [0, 0] })
})

test('a shorthand property keeps its meaning when renamed', () => {
  const into = `const ctx = new AudioContext();\nconst buffer = 1;\n`
  const text = `const buffer = 2;\nconst src = new ConvolverNode(ctx, { buffer });\n`
  const result = applyChanges(into, pasteSnippet(into, text).changes)
  expect(result).toContain('const buffer2 = 2;')
  expect(result).toContain('{ buffer: buffer2 }')
})

test('what is no code, or no place to put it, is refused', () => {
  const into = `const ctx = new AudioContext();\n`
  expect(() => pasteSnippet(into, 'some words, not code')).toThrow('not code')
  expect(() => pasteSnippet(into, 'hello')).toThrow('not code that makes nodes')
  expect(() => pasteSnippet('let x = 1;\n', 'const a = new GainNode(ctx);')).toThrow('AudioContext')
  expect(() =>
    pasteSnippet(into, 'const a = new AudioContext();\nconst b = new AudioContext();'),
  ).toThrow('more than one')
})

test('paste is an edit like the others', () => {
  const into = `const ctx = new AudioContext();\n`
  const edited = applyChanges(
    into,
    editChanges(
      into,
      { nodes: [], edges: [] },
      { type: 'paste', text: 'const g = new GainNode(ctx);' },
    ),
  )
  expect(edited).toBe(`${into}\nconst g = new GainNode(ctx);\n`)
})
