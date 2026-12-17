// The whole of it, as an agent does it: write a patch, find that it clips, lower the level, find that it does not.
import { afterEach, expect, test } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { act } from '../../src/agent/act.ts'
import { check } from '../../src/agent/observe.ts'
import { snapshot } from '../../src/agent/snapshot.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

// a supersaw: detuned saws, spread to both sides, far too loud
const SUPERSAW = `const ctx = new AudioContext();
const master = new GainNode(ctx, { gain: 3 });
master.connect(ctx.destination);
const VOICES = 5;
for (let i = 0; i < VOICES; i++) {
  const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 110, detune: (i - 2) * 12 });
  const amp = new GainNode(ctx, { gain: 0.3 });
  const pan = new StereoPannerNode(ctx, { pan: (i - 2) / 2 });
  saw.connect(amp).connect(pan).connect(master);
  saw.start();
}
`

test('an agent writes a supersaw, hears that it clips, turns it down, and hears that it is fine', async () => {
  session = new Session()
  const w = new Workspace(session, 'const ctx = new AudioContext();\n')
  await session.warmup(w.code)

  const written = await act(w, { steps: [{ action: 'setSource', code: SUPERSAW }] })
  expect(written.ok && written.steps[0]).toMatchObject({ ok: true })
  const started = await fromClick(() => act(w, { steps: [{ action: 'run' }] }))
  expect(started.ok && started.steps[0]).toMatchObject({ ok: true })
  expect(started.ok && started.steps[0]!.needsUserAction).toBeUndefined()
  expect(session.silent).toBe(true)

  const before = await check(w)
  if (!before.ok) throw new Error(before.error.message)
  const clipping = before.findings.find((f) => f.code === 'clipping')
  expect(clipping).toBeDefined()
  expect(clipping!.node).toBe('master')

  const seen = snapshot(w)
  expect(seen.ok && seen.nodes.find((n) => n.id === 'master')!.params).toEqual({ gain: 3 })

  const lowered = await act(w, {
    steps: [{ action: 'setParam', node: 'master', param: 'gain', value: 0.2 }],
  })
  expect(lowered.ok && lowered.steps[0]).toMatchObject({ ok: true })

  const after = await check(w)
  if (!after.ok) throw new Error(after.error.message)
  expect(after.findings.map((f) => f.code)).not.toContain('clipping')
  expect(after.findings.map((f) => f.code)).not.toContain('silent')
  expect(session.errors).toEqual([])
}, 40_000)
