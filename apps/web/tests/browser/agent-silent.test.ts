// A silent run is measured, not heard. Only a run that was asked to be silent is, and it stays so
// while the agent edits.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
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
