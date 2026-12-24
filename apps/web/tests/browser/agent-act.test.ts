// The steps that an agent takes, applied to a document.
import { expect, test } from 'vite-plus/test'
import { readMeta, type Graph, type GraphNode } from '@wada-wada/graph'
import { act } from '../../src/agent/act.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const code = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

/** A workspace of a session that is not run: edits only change the text. */
function bare(nodes: string[] = ['osc', 'destination']) {
  const session = new Session()
  session.ready = true
  const graph: Graph = {
    nodes: nodes.map((id): GraphNode => ({
      id,
      key: id,
      type: id === 'destination' ? 'AudioDestinationNode' : 'GainNode',
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    })),
    edges: [],
  }
  session.graph = graph
  return new Workspace(session, code)
}

test('a node is added and connected in one call, once the graph has it', async () => {
  const session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code)
  const result = await act(w, {
    steps: [
      { action: 'add', nodeType: 'GainNode' },
      { action: 'connect', from: 'gain', to: 'destination' },
    ],
  })
  if (!result.ok) throw new Error(result.error.message)
  expect(result.steps.map((s) => s.ok)).toEqual([true, true])
  expect(result.steps[0]!.created).toBe('gain')
  expect(w.code).toContain('new GainNode(ctx)')
  expect(w.code).toContain('gain.connect(ctx.destination)')
}, 30_000)

test('the first step waits for the warm-up that a new file starts', async () => {
  const session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code)
  // what a load does: the text is another one, and the graph is on its way
  const other = code.replace('220', '330')
  w.code = other
  void session.warmup(other)
  const result = await act(w, { steps: [{ action: 'add', nodeType: 'GainNode' }] })
  if (!result.ok) throw new Error(result.error.message)
  expect(result.steps[0]).toMatchObject({ ok: true })
  expect(w.code).toContain('new GainNode(ctx)')
}, 30_000)

test('a name that fits several nodes is not guessed, and the step is not made', async () => {
  const w = bare(['a/env', 'b/env', 'destination'])
  const result = await act(w, { steps: [{ action: 'delete', node: 'env' }] })
  if (!result.ok) throw new Error(result.error.message)
  expect(result.steps).toHaveLength(1)
  expect(result.steps[0]).toMatchObject({ ok: false, error: { code: 'ambiguous' } })
  expect(result.steps[0]!.error!.hint).toContain('a/env')
  expect(result.steps[0]!.error!.hint).toContain('b/env')
  expect(w.code).toBe(code)
})

test('a step that fails stops the call, and the steps before it stay', async () => {
  const w = bare()
  const result = await act(w, {
    steps: [
      { action: 'add', nodeType: 'GainNode' },
      { action: 'connect', from: 'nothing', to: 'destination' },
      { action: 'add', nodeType: 'DelayNode' },
    ],
  })
  if (!result.ok) throw new Error(result.error.message)
  expect(result.steps.map((s) => s.ok)).toEqual([true, false])
  expect(result.steps[1]!.error!.code).toBe('unknown')
  expect(w.code).toContain('new GainNode(ctx)')
  expect(w.code).not.toContain('DelayNode')
})

test('text that does not parse is refused with the message of the parser', async () => {
  const w = bare()
  const result = await act(w, { steps: [{ action: 'setSource', code: 'const x = (' }] })
  expect(result.ok && result.steps[0]!.error!.code).toBe('syntax')
  expect(result.ok && result.steps[0]!.error!.message).toMatch(/Unexpected token/)
  expect(w.code).toBe(code)
})

test('undo takes back the last change', async () => {
  const w = bare()
  await act(w, { steps: [{ action: 'add', nodeType: 'GainNode' }] })
  expect(w.code).not.toBe(code)
  const result = await act(w, { steps: [{ action: 'undo' }] })
  expect(result.ok && result.steps[0]!.ok).toBe(true)
  expect(w.code).toBe(code)
  const again = await act(w, { steps: [{ action: 'undo' }] })
  expect(again.ok && again.steps[0]!.error!.code).toBe('refused')
})

test('nothing is changed while the text is typed over and has not been run', async () => {
  const w = bare()
  w.session.source = 'something else'
  const result = await act(w, { steps: [{ action: 'add', nodeType: 'GainNode' }] })
  expect(result).toMatchObject({ ok: false, error: { code: 'busy' } })
  expect(w.code).toBe(code)
})

test('an edit that the graph refuses is refused with its reason', async () => {
  const w = bare()
  const result = await act(w, {
    steps: [{ action: 'setParam', node: 'osc', param: 'frequency', value: 440 }],
  })
  expect(result.ok && result.steps[0]).toMatchObject({
    ok: false,
    error: { code: 'refused', message: 'the node has no source' },
  })
})

test('a step of a kind that is not known, or without what it needs, is told so', async () => {
  const w = bare()
  const result = await act(w, {
    steps: [{ action: 'fly' } as never],
  })
  expect(result.ok && result.steps[0]!.error!.code).toBe('unknown-action')
  const missing = await act(w, { steps: [{ action: 'connect', from: 'osc' } as never] })
  expect(missing.ok && missing.steps[0]!.error!.code).toBe('bad-step')
  const type = await act(w, { steps: [{ action: 'add', nodeType: 'Banana' }] })
  expect(type.ok && type.steps[0]!.error!.code).toBe('bad-step')
})

test('lines of the document are replaced, inserted and deleted by their numbers', async () => {
  const w = bare()
  // 1 const ctx, 2 osc, 3 connect, 4 start
  const replaced = await act(w, {
    steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(1);' }],
  })
  expect(replaced.ok).toBe(true)
  expect(w.code).toBe(code.replace('osc.start();', 'osc.start(1);'))

  await act(w, {
    steps: [{ action: 'setLines', from: 2, to: 1, code: 'const a = 1;\nconst b = 2;' }],
  })
  expect(w.code.split('\n').slice(0, 4)).toEqual([
    'const ctx = new AudioContext();',
    'const a = 1;',
    'const b = 2;',
    'const osc = new OscillatorNode(ctx, { frequency: 220 });',
  ])

  await act(w, { steps: [{ action: 'setLines', from: 2, to: 3, code: '' }] })
  expect(w.code.startsWith('const ctx = new AudioContext();\nconst osc =')).toBe(true)

  // after the last line
  const total = w.code.split('\n').length - 1
  await act(w, { steps: [{ action: 'setLines', from: total + 1, to: total, code: '// end' }] })
  expect(w.code.endsWith('osc.start(1);\n// end\n')).toBe(true)
  expect(w.history.at(-1)!.source).toBe('agent')
})

test('lines out of range, or text that does not parse, change nothing', async () => {
  const w = bare()
  const out = await act(w, { steps: [{ action: 'setLines', from: 9, to: 9, code: 'x' }] })
  expect(!out.ok || out.steps[0]!.ok).toBe(false)
  const late = await act(w, { steps: [{ action: 'setLines', from: 3, to: 2.5, code: 'x' }] })
  expect(!late.ok || late.steps[0]!.ok).toBe(false)
  const broken = await act(w, {
    steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(' }],
  })
  expect(!broken.ok || broken.steps[0]!.ok).toBe(false)
  expect(w.code).toBe(code)
})

const block = '/* @wada\n{\n  "cells": { "osc": [2, 3] }\n}\n*/\n'

/** A workspace whose document has a layout block at its end. */
function placed() {
  const w = bare()
  w.setSource(`${code}\n${block}`, 'user')
  return w
}

test('a new text without a layout block keeps the one the document has', async () => {
  const w = placed()
  const done = await act(w, {
    steps: [{ action: 'setSource', code: 'const ctx = new AudioContext();\n' }],
  })
  expect(done.ok && done.steps[0]!.ok).toBe(true)
  expect(w.code).toBe(`const ctx = new AudioContext();\n\n${block}`)
})

test('a new text with a layout block of its own replaces it', async () => {
  const w = placed()
  const mine = block.replace('[2, 3]', '[9, 9]')
  await act(w, {
    steps: [{ action: 'setSource', code: `const ctx = new AudioContext();\n\n${mine}` }],
  })
  expect(w.code).toBe(`const ctx = new AudioContext();\n\n${mine}`)
})

test('lines are those of the code, and the block stays after a change of them', async () => {
  const w = placed()
  await act(w, { steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(1);' }] })
  expect(w.code).toBe(`${code.replace('osc.start();', 'osc.start(1);')}\n${block}`)
  // the block has no line to be reached
  const past = await act(w, { steps: [{ action: 'setLines', from: 7, to: 7, code: 'x' }] })
  expect(!past.ok || past.steps[0]!.ok).toBe(false)
  expect(w.code).toContain(block)
})

test('a new file is opened by the page, and a page that cannot says so', async () => {
  const w = bare()
  let opened = 0
  const result = await act(
    w,
    { steps: [{ action: 'newFile' }] },
    {
      newFile: () => {
        opened++
        w.code = 'const ctx = new AudioContext()\n'
      },
    },
  )
  expect(result).toMatchObject({ ok: true, steps: [{ ok: true, changed: ['document'] }] })
  expect(opened).toBe(1)
  expect(w.code).toBe('const ctx = new AudioContext()\n')

  const without = await act(bare(), { steps: [{ action: 'newFile' }] })
  expect(without).toMatchObject({
    ok: true,
    steps: [{ ok: false, error: { code: 'unsupported' } }],
  })
})

test('a node is moved to a floor, and a cell that is not whole numbers is refused', async () => {
  const w = bare()
  const up = await act(w, { steps: [{ action: 'move', node: 'osc', cell: [2, 1, 1] }] })
  expect(up).toMatchObject({ ok: true, steps: [{ ok: true, changed: ['osc'] }] })
  expect(readMeta(w.code).meta?.cells?.osc).toEqual([2, 1, 1])
  // the first floor is written with two numbers
  await act(w, { steps: [{ action: 'move', node: 'osc', cell: [2, 1, 0] }] })
  expect(readMeta(w.code).meta?.cells?.osc).toEqual([2, 1])
  for (const cell of [[1], [1, 2, 3, 4], [1.5, 0], [0, 0, 0.5]]) {
    const refused = await act(w, { steps: [{ action: 'move', node: 'osc', cell: cell as never }] })
    expect(refused).toMatchObject({ steps: [{ ok: false, error: { code: 'bad-step' } }] })
  }
})

test('a node is added on a floor: of the camera by default, or the one that is asked for', async () => {
  const w = bare()
  const asked: (number | undefined)[] = []
  w.view = {
    cells: () => ({}),
    floor: () => 2,
    freeCell: (_type, floor) => {
      asked.push(floor)
      return [floor ?? 2, 0, floor ?? 2]
    },
  }
  await act(w, { steps: [{ action: 'add', nodeType: 'GainNode', floor: -1 }] })
  expect(asked).toEqual([-1])
  expect(w.placing).toEqual({ gain: [-1, 0, -1] })
  // a cell is taken as it comes, and a floor is added to a cell that has none
  await act(w, { steps: [{ action: 'add', nodeType: 'DelayNode', cell: [3, 3], floor: 1 }] })
  expect(w.placing).toEqual({ delay: [3, 3, 1] })
  const bad = await act(w, { steps: [{ action: 'add', nodeType: 'GainNode', floor: 0.5 }] })
  expect(bad).toMatchObject({ steps: [{ ok: false, error: { code: 'bad-step' } }] })
})

test('a cell that a node holds on any floor is refused, for a move and for an add', async () => {
  const w = bare()
  const held = new Set(['3,3'])
  w.view = {
    cells: () => ({}),
    freeCell: () => [0, 0],
    fits: ([q, r]) => !held.has(`${q},${r}`),
  }
  const before = w.code
  const moved = await act(w, { steps: [{ action: 'move', node: 'osc', cell: [3, 3, 2] }] })
  expect(moved).toMatchObject({ steps: [{ ok: false, error: { code: 'occupied' } }] })
  const added = await act(w, {
    steps: [{ action: 'add', nodeType: 'GainNode', cell: [3, 3], floor: -1 }],
  })
  expect(added).toMatchObject({ steps: [{ ok: false, error: { code: 'occupied' } }] })
  expect(w.code).toBe(before)
  const free = await act(w, { steps: [{ action: 'move', node: 'osc', cell: [4, 3, 2] }] })
  expect(free).toMatchObject({ steps: [{ ok: true }] })
})
