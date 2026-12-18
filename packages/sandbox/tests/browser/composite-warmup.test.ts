// A composite forwards `connect` to an inner node: the warm-up must not wait for what it can't see.
import { expect, test } from 'vite-plus/test'
import { applyChanges, editChanges } from '@wada-wada/graph'
import { createSandbox } from '../../src/index.ts'
import { fixture } from '../fixtures.ts'

const piano = fixture('instrument-held')
const composite = fixture('composite')
const synth = fixture('composite-timer')

const warmed = async (source: string) => {
  const sandbox = createSandbox(source, { warmup: true })
  const started = performance.now()
  const snapshot = await sandbox.warm()
  const took = performance.now() - started
  sandbox.dispose()
  return { snapshot, took }
}

test('a connected composite does not hold up the warm-up', async () => {
  const { took, snapshot } = await warmed(composite)
  expect(snapshot.graph.nodes.length).toBeGreaterThan(0)
  expect(took).toBeLessThan(1500)
})

test('a composite that is added and not yet connected does not hold it up either', async () => {
  const { snapshot } = await warmed(piano)
  const next = applyChanges(
    piano,
    editChanges(piano, snapshot.graph, { type: 'add', nodeType: 'CompositeFX' }),
  )
  const { took, snapshot: after } = await warmed(next)
  expect(after.graph.nodes.length).toBeGreaterThan(snapshot.graph.nodes.length)
  expect(took).toBeLessThan(1500)
})

test('a composite made by a timer has its members, as one made at the top level', async () => {
  const { snapshot } = await warmed(synth)
  const note = snapshot.graph.nodes.find((n) => n.type === 'PluckTone')
  expect(note?.members?.length).toBe(4)
  for (const id of note!.members!)
    expect(snapshot.graph.nodes.find((n) => n.id === id)?.within).toBe(note!.id)
})

test('an added composite source is a node of its own, with the params it shows', async () => {
  const sandbox = createSandbox(piano, { warmup: true })
  const before = await sandbox.warm()
  const next = applyChanges(
    piano,
    editChanges(piano, before.graph, { type: 'add', nodeType: 'CompositeSource' }),
  )
  sandbox.dispose()
  const added = createSandbox(next, { warmup: true })
  const { graph } = await added.warm()
  const node = graph.nodes.find((n) => n.type === 'CompositeSource')
  expect(node).toBeDefined()
  // three voices, their drift, and the constants that drive them
  expect(node?.members?.length).toBeGreaterThan(3)
  const live = await added.live()
  expect(Object.keys(live.nodes[node!.id]?.params ?? {})).toEqual(
    expect.arrayContaining(['frequency', 'spread', 'drift', 'gain']),
  )
  // the offset of the constant that it extends does nothing, and the class hides it
  expect(Object.keys(live.nodes[node!.id]?.params ?? {})).not.toContain('offset')
  added.dispose()
})

test('every member of a composite says which it is within, and no member is left out of the graph', async () => {
  const sandbox = createSandbox(piano, { warmup: true })
  const before = await sandbox.warm()
  const next = applyChanges(
    piano,
    editChanges(piano, before.graph, { type: 'add', nodeType: 'CompositeSource' }),
  )
  sandbox.dispose()
  const added = createSandbox(next, { warmup: true })
  const { graph } = await added.warm()
  const node = graph.nodes.find((n) => n.type === 'CompositeSource')!
  const ids = new Set(graph.nodes.map((n) => n.id))
  const missing = node.members!.filter((id) => !ids.has(id))
  const unmarked = node.members!.filter(
    (id) => graph.nodes.find((n) => n.id === id)?.within !== node.id,
  )
  added.dispose()
  expect({ members: node.members!.length, missing, unmarked }).toEqual({
    members: node.members!.length,
    missing: [],
    unmarked: [],
  })
})
