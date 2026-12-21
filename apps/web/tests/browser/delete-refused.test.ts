// A delete that is refused leaves the node in sight.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'

const CODE = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
const level = new GainNode(ctx, { gain: 0.2 });
osc.connect(level).connect(ctx.destination);
osc.start();
const also = level;
`

let session: Session | undefined
afterEach(() => session?.stop())

test('a node whose delete is refused is not hidden', async () => {
  const made = (session = new Session())
  const w = new Workspace(made, CODE)
  // the app has a view, which places the nodes before an edit of the cables
  w.view = { cells: () => ({}) } as unknown as Workspace['view']
  await fromClick(() => void made.run(CODE, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  expect(w.apply({ type: 'delete', node: 'level' })).toBe(false)
  expect(w.refused).not.toBe('')
  expect([...w.deleted]).toEqual([])
})

test('a delete that is undone at once is not hidden', async () => {
  const made = (session = new Session())
  const code = CODE.replace('const also = level;\n', '')
  const w = new Workspace(made, code)
  w.view = { cells: () => ({}) } as unknown as Workspace['view']
  await fromClick(() => void made.run(code, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  expect(w.apply({ type: 'delete', node: 'level' })).toBe(true)
  w.undo()
  expect(w.code).toBe(code)
  expect([...w.deleted]).toEqual([])
})
