// A silent run is measured, not heard. Only a run that was asked to be silent is, and it stays so
// while the agent edits.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { act } from '../../src/agent/act.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const code = `const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
source.connect(ctx.destination);
source.start();
`

let session: Session | undefined
afterEach(() => session?.stop())

/** What the destination says about its output, once the run has measured it. */
async function output(s: Session) {
  await vi.waitFor(() => expect(s.live.destination?.output).toBeTruthy(), 10_000)
  return s.live.destination!
}

test('a run that is asked to be silent has no output and is still measured', async () => {
  session = new Session()
  await fromClick(() => void session!.run(code, false, true))
  const destination = await output(session)
  expect(session.silent).toBe(true)
  expect(destination.output!.silent).toBe(true)
  await vi.waitFor(() => expect(session!.live.destination!.signal!.peak).toBeCloseTo(0.5, 2))
}, 30_000)

test('a run of the user is heard', async () => {
  session = new Session()
  await fromClick(() => void session!.run(code))
  const destination = await output(session)
  expect(session.silent).toBe(false)
  expect(destination.output!.silent).toBeFalsy()
}, 30_000)

test('an edit of the agent in a silent run runs it again, and still silently', async () => {
  session = new Session()
  const w = new Workspace(session, code)
  await fromClick(() => void session!.run(code, false, true))
  await output(session)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(w.apply({ type: 'add', nodeType: 'GainNode' }, 'agent')).toBe(true)
  await vi.waitFor(() => expect(session!.source).toBe(w.code), 10_000)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  const destination = await output(session)
  expect(session.silent).toBe(true)
  expect(destination.output!.silent).toBe(true)
}, 40_000)

const patch = `const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const level = new GainNode(ctx, { gain: 0.5 });
const tone = new OscillatorNode(ctx, { type: 'sawtooth' });
source.connect(level);
tone.connect(level);
level.connect(ctx.destination);
source.start();
tone.start();
`

test('a value that a step set is what the next snapshot says, with no waiting by the agent', async () => {
  const { act } = await import('../../src/agent/act.ts')
  const { snapshot } = await import('../../src/agent/snapshot.ts')
  session = new Session()
  const w = new Workspace(session, patch)
  await fromClick(() => void session!.run(patch, false, true))
  await output(session)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  const read = (id: string, param: string) => {
    const result = snapshot(w)
    return result.ok ? result.nodes.find((n) => n.id === id)?.params[param] : undefined
  }
  // one that the code has a number for, and one that it does not: that one is a line that is added
  for (const [id, param, value] of [
    ['level', 'gain', 0.2],
    ['tone', 'detune', 37],
    ['level', 'gain', 0.9],
    ['tone', 'detune', 12],
  ] as const) {
    const done = await act(w, { steps: [{ action: 'setParam', node: id, param, value }] })
    expect(done.ok && done.steps[0]!.ok).toBe(true)
    // the step says that it saw the value
    expect(done.ok && done.steps[0]!.seen).toBe(true)
    expect(read(id, param)).toBe(value)
  }
}, 60_000)

test('restarts counts the runs of the session: a live value, a new node and its delete are not one, a changed line is', async () => {
  const { act } = await import('../../src/agent/act.ts')
  const { snapshot } = await import('../../src/agent/snapshot.ts')
  session = new Session()
  const w = new Workspace(session, patch)
  const restarts = () => {
    const result = snapshot(w)
    if (!result.ok) throw new Error(result.error.message)
    return result.run.restarts
  }
  expect(restarts()).toBe(0)
  await fromClick(() => void session!.run(patch, false, true))
  await output(session)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(restarts()).toBe(1)
  const live = await act(w, {
    steps: [{ action: 'setParam', node: 'level', param: 'gain', value: 0.2 }],
  })
  expect(live).toMatchObject({ ok: true, steps: [{ ok: true }] })
  expect(restarts()).toBe(1)
  const added = await act(w, {
    steps: [
      { action: 'add', nodeType: 'GainNode' },
      { action: 'connect', from: 'gain', to: 'destination' },
    ],
  })
  expect(added).toMatchObject({ ok: true })
  // the node and its cable are added at the end of the text: they play without a run
  expect(restarts()).toBe(1)
  const deleted = await act(w, { steps: [{ action: 'delete', node: 'gain' }] })
  expect(deleted).toMatchObject({ ok: true, steps: [{ ok: true }] })
  expect(restarts()).toBe(1)
  // an option of a node that cables name can't be given to what plays
  const code = w.code.replace('{ gain: 0.2 }', "{ gain: 0.2, channelCountMode: 'explicit' }")
  const changed = await act(w, { steps: [{ action: 'setSource', code }] })
  expect(changed).toMatchObject({ ok: true, steps: [{ ok: true }] })
  expect(restarts()).toBe(2)
}, 40_000)

const computed = `const ctx = new AudioContext();
const base = 110;
const osc = new OscillatorNode(ctx, { frequency: base * 2 });
osc.connect(ctx.destination);
osc.start();
`

test('a number that a param was put in place from is heard; one that is only computed with is pending', async () => {
  const { act } = await import('../../src/agent/act.ts')
  session = new Session()
  const w = new Workspace(session, patch)
  await fromClick(() => void session!.run(patch, false, true))
  await output(session)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  const lines = async (from: number, code: string) => {
    const result = await act(w, { steps: [{ action: 'setLines', from, to: from, code }] })
    if (result.ok) expect(result.steps[0]!.error).toBeUndefined()
    expect(result).toMatchObject({ ok: true, steps: [{ ok: true }] })
  }
  // the number of the param is put in place on what plays, so nothing is waiting for a run
  await lines(3, 'const level = new GainNode(ctx, { gain: 0.4 });\n')
  await new Promise((r) => setTimeout(r, 300))
  expect(session.pending).toBe(false)
  // a number that nothing but code reads: nobody can put it in place
  const other = new Session()
  session.stop()
  session = other
  const w2 = new Workspace(session, computed)
  await fromClick(() => void session!.run(computed, false, true))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  const second = await act(w2, {
    steps: [{ action: 'setLines', from: 2, to: 2, code: 'const base = 220;\n' }],
  })
  expect(second).toMatchObject({ ok: true, steps: [{ ok: true }] })
  await vi.waitFor(() => expect(session!.pending).toBe(true), 5_000)
}, 60_000)

test('a run by the user is not refused while they play', async () => {
  session = new Session()
  const w = new Workspace(session, code)
  await fromClick(() => void session!.run(code))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  const refused = await act(w, { steps: [{ action: 'stop' }] })
  expect(refused.ok && refused.steps[0]!.error?.code).toBe('user-playing')
  const taken = await act(w, { steps: [{ action: 'stop' }] }, { user: true })
  expect(taken.ok && taken.steps[0]!.ok).toBe(true)
}, 30_000)
