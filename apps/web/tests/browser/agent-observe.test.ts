// Measuring a patch that runs, and telling what is wrong with it.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { act } from '../../src/agent/act.ts'
import { check, observe } from '../../src/agent/observe.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

/** Runs a document the way an agent does: from a click, silently. */
async function start(code: string) {
  session = new Session()
  const w = new Workspace(session, code)
  const result = await fromClick(() => act(w, { steps: [{ action: 'run' }] }))
  if (!result.ok) throw new Error(result.error.message)
  expect(result.steps[0]).toMatchObject({ ok: true })
  expect(session.silent).toBe(true)
  return w
}

const TONE = (gain: number) => `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
const amp = new GainNode(ctx, { gain: ${gain} });
osc.connect(amp).connect(ctx.destination);
osc.start();
`

test('a patch that is too loud clips, and the finding names where', async () => {
  const w = await start(TONE(2))
  const seen = await observe(w, { seconds: 0.4 })
  if (!seen.ok) throw new Error(seen.error.message)
  expect(seen.destinations[0]).toMatchObject({ clipping: true, silent: false })
  expect(seen.destinations[0]!.peak).toBeGreaterThan(1.9)
  const found = await check(w)
  if (!found.ok) throw new Error(found.error.message)
  expect(found.findings.map((f) => f.code)).toContain('clipping')
  expect(found.findings.find((f) => f.code === 'clipping')!.node).toBe('amp')
}, 30_000)

test('a patch at a fair level has nothing wrong with it, and a stereo image', async () => {
  const w = await start(TONE(0.5))
  const seen = await observe(w, { seconds: 0.4 })
  if (!seen.ok) throw new Error(seen.error.message)
  const d = seen.destinations[0]!
  expect(d.clipping).toBe(false)
  expect(d.peak).toBeCloseTo(0.5, 1)
  // a mono source on a stereo output has both sides the same
  expect(d.correlation).toBeGreaterThan(0.99)
  expect(d.width).toBeLessThan(0.05)
  expect(d.bands).toHaveLength(8)
  const found = await check(w)
  expect(found.ok && found.findings.map((f) => f.code)).toEqual(['mono'])
}, 30_000)

test('a patch that nothing reaches the output of is silent', async () => {
  const w = await start(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.start();
`)
  const found = await check(w)
  expect(found.ok && found.findings.map((f) => f.code)).toContain('silent')
}, 30_000)

test('what the code threw is a finding', async () => {
  const w = await start(`
const ctx = new AudioContext();
throw new Error('no good');
`)
  const found = await check(w)
  const error = found.ok && found.findings.find((f) => f.code === 'error')
  expect(error && error.message).toContain('no good')
}, 30_000)

test('a node can be asked for by name', async () => {
  const w = await start(TONE(0.5))
  const seen = await observe(w, { seconds: 0.3, nodes: ['amp'] })
  expect(seen.ok && seen.nodes.amp).toMatchObject({ clipping: false, silent: false })
  expect(seen.ok && seen.nodes.amp!.peak).toBeCloseTo(0.5, 1)
}, 30_000)

test('nothing is measured when nothing runs', async () => {
  const w = new Workspace(new Session(), TONE(1))
  expect(await observe(w, {})).toMatchObject({ ok: false, error: { code: 'not-running' } })
})

test('when the browser has not let audio start, there are no numbers, and the user is asked', async () => {
  const w = new Workspace(new Session(), TONE(1))
  w.session.playing = true
  w.session.blocked = true
  const seen = await observe(w, { seconds: 0.2 })
  expect(seen).toMatchObject({ ok: true, needsUserAction: 'audio-start', destinations: [] })
})

test('a note can be played, a node muted, and the run stopped, from steps', async () => {
  const w = await start(`${TONE(0.5)}
/**
 * @instrument
 * @param {number} time  @time
 * @param {number} midi  @midi
 */
function blip(time, midi) {
  const o = new OscillatorNode(ctx, { frequency: 440 });
  o.connect(ctx.destination);
  o.start(time);
  o.stop(time + 0.1);
}
`)
  const played = await act(w, { steps: [{ action: 'play', instrument: 'blip', note: 60 }] })
  expect(played.ok && played.steps[0]).toMatchObject({ ok: true })
  const muted = await act(w, { steps: [{ action: 'mute', node: 'amp', on: true }] })
  expect(muted.ok && muted.steps[0]).toMatchObject({ ok: true })
  expect(w.session.muted.has('amp')).toBe(true)
  const stopped = await act(w, { steps: [{ action: 'stop' }] })
  expect(stopped.ok && stopped.steps[0]).toMatchObject({ ok: true })
  expect(w.session.playing).toBe(false)
}, 30_000)

test('a run that the user is listening to is not taken over or stopped by the agent', async () => {
  session = new Session()
  const w = new Workspace(session, TONE(0.5))
  await fromClick(() => void session!.run(w.code))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(session.silent).toBe(false)
  const run = await act(w, { steps: [{ action: 'run' }] })
  expect(run.ok && run.steps[0]).toMatchObject({ ok: false, error: { code: 'user-playing' } })
  const stop = await act(w, { steps: [{ action: 'stop' }] })
  expect(stop.ok && stop.steps[0]).toMatchObject({ ok: false, error: { code: 'user-playing' } })
  expect(session.playing).toBe(true)
  expect(session.silent).toBe(false)
  // it can be measured all the same
  const seen = await observe(w, { seconds: 0.3 })
  expect(seen.ok && seen.destinations[0]!.peak).toBeCloseTo(0.5, 1)
}, 30_000)
