// The document and the edits made to it, without the app around them.
import { expect, test } from 'vite-plus/test'
import { Session } from '../../src/session.svelte.ts'
import { readMeta, type GraphNode } from '@wada-wada/graph'
import { Workspace } from '../../src/workspace.svelte.ts'

const base = 'const ctx = new AudioContext();\n'

/** A workspace whose graph counts as run, so that edits are taken. */
function make(code = base) {
  const session = new Session()
  session.ready = true
  return new Workspace(session, code)
}

test('an edit changes the code, selects what it made and is kept to be undone', () => {
  const w = make()
  expect(w.apply({ type: 'add', nodeType: 'GainNode' })).toBe(true)
  expect(w.code).toContain('new GainNode(ctx)')
  expect(w.selected).toEqual(['gain'])
  expect(w.history).toHaveLength(1)
  expect(w.history[0]).toEqual({ code: base, source: 'user', added: 'gain' })
})

test('undoing an add hides the node until the run is without it, so it is not shown on another cell', () => {
  const w = make()
  w.apply({ type: 'add', nodeType: 'GainNode' })
  expect(w.undo()).toBe(true)
  expect([...w.deleted]).toEqual(['gain'])
  w.apply({ type: 'add', nodeType: 'GainNode' })
  w.apply({ type: 'delete', node: 'gain' })
  expect(w.undo()).toBe(true)
  expect([...w.deleted]).toEqual(['gain'])
})

test('an edit that is refused says why and leaves the code', () => {
  const w = make('const x = 1;\n')
  expect(w.apply({ type: 'add', nodeType: 'GainNode' })).toBe(false)
  expect(w.refused).toContain('AudioContext')
  expect(w.code).toBe('const x = 1;\n')
  expect(w.history).toHaveLength(0)
})

test('typed text that has not been run is not overwritten by an edit of the graph', () => {
  const w = make()
  w.session.source = 'something else'
  expect(w.edited).toBe(true)
  expect(w.apply({ type: 'add', nodeType: 'GainNode' })).toBe(false)
  expect(w.code).toBe(base)
})

test('undo goes back one change at a time', () => {
  const w = make()
  w.apply({ type: 'add', nodeType: 'GainNode' }, 'agent')
  const first = w.code
  w.apply({ type: 'add', nodeType: 'DelayNode' }, 'agent')
  expect(w.history.map((h) => h.source)).toEqual(['agent', 'agent'])
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(first)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(base)
  expect(w.undo()).toBe(false)
})

test('a new document replaces the code, and code that does not parse is refused', () => {
  const w = make()
  const next = `${base}const amp = new GainNode(ctx);\n`
  expect(w.setSource(next, 'agent')).toEqual({ ok: true })
  expect(w.code).toBe(next)
  const broken = w.setSource('const x = (', 'agent')
  expect(broken.ok).toBe(false)
  expect(!broken.ok && broken.reason).toMatch(/Unexpected token/)
  expect(w.code).toBe(next)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(base)
})

test('the history is kept to 100 changes', () => {
  const w = make()
  for (let i = 0; i < 105; i++) w.setSource(`${base}// ${i}\n`)
  expect(w.history).toHaveLength(100)
})

test('the placing of a node that was just added is not a change of its own to undo', () => {
  const w = make()
  w.apply({ type: 'add', nodeType: 'GainNode' })
  w.apply({ type: 'place', cells: { gain: [1, 1] } }, 'user', false)
  expect(w.code).toContain('"gain"')
  expect(w.history).toHaveLength(1)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(base)
})

test('undo does not throw away text that was typed after the last change', () => {
  const w = make()
  w.apply({ type: 'add', nodeType: 'GainNode' }, 'agent')
  const typed = `${w.code}// typed by the user\n`
  w.code = typed
  expect(w.undo()).toBe(false)
  expect(w.code).toBe(typed)
  // a change of where nodes are is not typing: it does not stop an undo
  const v = make()
  v.apply({ type: 'add', nodeType: 'GainNode' }, 'agent')
  v.apply({ type: 'place', cells: { gain: [1, 1] } }, 'user', false)
  expect(v.undo()).toBe(true)
  expect(v.code).toBe(base)
})

test('moving a node is a change of its own to undo', () => {
  const w = make()
  w.apply({ type: 'add', nodeType: 'GainNode' })
  const added = w.code
  w.apply({ type: 'place', cells: { gain: [1, 1] } })
  const moved = w.code
  expect(moved).not.toBe(added)
  expect(w.history).toHaveLength(2)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(added)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(base)
})

const named = (id: string): GraphNode => ({
  id,
  key: id,
  type: 'GainNode',
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
})

test('a new node does not go on a cell that a node of its own graph took in the meantime', async () => {
  const w = make()
  // the free cell is chosen before the graph has the members of the composite
  let asked = 0
  let cells: Record<string, [number, number]> = {}
  w.view = {
    cells: () => cells,
    freeCell: () => (asked++ ? [4, 0] : [1, 0]),
  }
  const id = w.addNode('CompositeSource')
  expect(id).toBe('compositeSource')
  expect(w.placing).toEqual({ compositeSource: [1, 0] })
  // the graph comes, and a member of the composite is laid out on that cell
  w.session.graph = { nodes: [named('compositeSource'), named('depth')], edges: [] }
  cells = { depth: [1, 0], compositeSource: [2, 0] }
  w.place()
  await new Promise((r) => setTimeout(r, 50))
  expect(readMeta(w.code).meta?.cells?.compositeSource).toEqual([4, 0])
})

test('a cell that is still free is kept', async () => {
  const w = make()
  w.view = { cells: () => ({ other: [0, 0] }), freeCell: () => [1, 0] }
  w.addNode('GainNode')
  w.session.graph = { nodes: [named('gain'), named('other')], edges: [] }
  w.place()
  await new Promise((r) => setTimeout(r, 50))
  expect(readMeta(w.code).meta?.cells?.gain).toEqual([1, 0])
})

test('setSource replaces the layout block with the text, and keeps none', async () => {
  const w = make()
  w.apply({ type: 'place', cells: { osc: [2, 3] } })
  expect(w.code).toContain('/* @wada')
  const done = w.setSource('const ctx = new AudioContext();\n', 'agent')
  expect(done.ok).toBe(true)
  expect(w.code).not.toContain('/* @wada')
})
