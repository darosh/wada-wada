// A composite forwards `connect` to an inner node: the warm-up must not wait for what it can't see.
import { expect, test } from 'vite-plus/test'
import { applyChanges, editChanges } from '@wada-wada/graph'
import { createSandbox } from '../../src/index.ts'
import piano from '../../../../examples/play-piano.js?raw'
import composite from '../../../../examples/composite.js?raw'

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
    editChanges(piano, snapshot.graph, { type: 'add', nodeType: 'Composite' }),
  )
  const { took, snapshot: after } = await warmed(next)
  expect(after.graph.nodes.length).toBeGreaterThan(snapshot.graph.nodes.length)
  expect(took).toBeLessThan(1500)
})
