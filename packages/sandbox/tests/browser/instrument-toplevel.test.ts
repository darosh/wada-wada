// Instruments called at the top level make the same graph as those played afterwards: they are
// voices, not a node set for each call of setup. The warm-up and a plain run must agree, or the
// run's graph is merged over a warm-up graph of other ids.
import { expect, test } from 'vite-plus/test'
import { withSkeleton } from '@wada-wada/graph'
import { createSandbox } from '../../src/index.ts'
import { fixture } from '../fixtures.ts'

const source = fixture('instrument-toplevel')
const ids = (nodes: { id: string }[]) => nodes.map((n) => n.id).toSorted()

test('a run and a warm-up of instruments called in setup have the same nodes', async () => {
  const warmed = createSandbox(source, { warmup: true })
  const warm = (await warmed.warm()).graph
  warmed.dispose()
  const played = createSandbox(source)
  const run = (await played.run()).graph
  played.dispose()

  expect(ids(run.nodes)).toEqual(ids(warm.nodes))
  // one set of nodes for the bells, not one for each that setup played
  expect(run.nodes.filter((n) => n.id.endsWith('additive/out'))).toHaveLength(1)
  expect(run.nodes.filter((n) => n.id.endsWith('fm/carrier'))).toHaveLength(1)
  // so the run over the warm-up has nothing twice
  expect(withSkeleton(run, warm).nodes).toHaveLength(run.nodes.length)
})
