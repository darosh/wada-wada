// The params whose written number differs between two texts of a document, which a running patch can take.
import { expect, test } from 'vite-plus/test'
import type { Graph } from '@wada-wada/graph'
import { Session } from '../../src/session.svelte.ts'
import { changedParams } from '../../src/live-params.ts'

const doc = (frequency: number, gain = 0.2) => `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: ${frequency} });
const level = new GainNode(ctx, { gain: ${gain} });
osc.connect(level);
level.connect(ctx.destination);
osc.start();
`

/** The graph of a text, as a warm-up finds it, and the names of the params of its nodes. */
async function version(code: string) {
  const session = new Session()
  await session.warmup(code)
  const names = (id: string) => Object.keys(session.live[id]?.params ?? {})
  return { version: { code, graph: session.graph satisfies Graph }, names }
}

test('a number that changed in a constructor is a changed param, with its place in the new text', async () => {
  const before = doc(220)
  const after = doc(330)
  const [a, b] = [await version(before), await version(after)]
  const changes = changedParams(a.version, b.version, b.names)
  expect(changes).toEqual([
    { node: 'osc', param: 'frequency', value: 330, start: after.indexOf('330') },
  ])
}, 30_000)

test('two numbers that changed are two params; one that did not is left out', async () => {
  const before = doc(220, 0.2)
  const after = doc(330, 0.5)
  const [a, b] = [await version(before), await version(after)]
  const changes = changedParams(a.version, b.version, b.names)
  expect(changes.map((c) => [c.node, c.param, c.value])).toEqual([
    ['osc', 'frequency', 330],
    ['level', 'gain', 0.5],
  ])
  const same = changedParams(a.version, a.version, a.names)
  expect(same).toEqual([])
}, 30_000)
