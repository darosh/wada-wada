// A Web Audio Module (examples/external-wam.js): a WamNode among the nodes, and sound from it.
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vite-plus/test'
import loudness from 'virtual:wada-loudness'
import wam from '../../../../examples/external-wam.js?raw'
import { createSandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'
import { connect, live, reset, run } from './frame-harness.ts'

beforeAll(() => connect())
afterEach(async () => {
  await reset()
})
afterAll(async () => {
  await reset()
})

test('a synth and an effect as WAMs are in the graph and make sound', async () => {
  const state = await fromClick(() => run(wam, { warmup: false, meter: loudness }))
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () => {
      const now = await live()
      expect(now.contexts[0]?.state).toBe('running')
      expect(now.levels[0]).toBeGreaterThan(0.01)
    },
    { timeout: 15000 },
  )
  const types = state.report.nodes.map((n) => n.type)
  console.log(JSON.stringify(types), JSON.stringify(state.report.edges ?? state.report))
  expect(
    types.filter((t) => t === 'SynthNode' || t === 'TremoloNode' || t === 'AudioWorkletNode')
      .length,
  ).toBeGreaterThanOrEqual(2)
})

// the frame of the app, with its content security policy: scripts from blob: and two CDNs only
test('in the sandbox iframe, under its CSP, the WAMs run too', async () => {
  const sandbox = createSandbox(wam)
  const state = await fromClick(() => sandbox.run())
  try {
    expect(state.errors).toEqual([])
    await vi.waitFor(
      async () => {
        const now = await sandbox.live()
        expect(now.contexts[0]?.state).toBe('running')
        expect(now.levels[0]).toBeGreaterThan(0.01)
      },
      { timeout: 15000 },
    )
  } finally {
    sandbox.dispose()
  }
})
