// Mod+S writes the values that were kept in what plays into the code, with the pen off.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'

const CODE = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
const level = new GainNode(ctx, { gain: 0.2 });
osc.connect(level).connect(ctx.destination);
osc.start();
`

let session: Session | undefined
afterEach(() => session?.stop())

async function start() {
  const made = (session = new Session())
  const w = new Workspace(made, CODE, false)
  w.view = { cells: () => ({}) } as unknown as Workspace['view']
  await fromClick(() => void made.run(CODE, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  return { made, w }
}

test('values kept in what plays are written, of the selected nodes or all', async () => {
  const { w } = await start()
  expect(w.apply({ type: 'setParam', node: 'level', param: 'gain', value: 0.7 })).toBe(true)
  expect(w.code).toBe(CODE)
  await vi.waitFor(() => expect(w.session.live.level?.params.gain?.value).toBeCloseTo(0.7), 5000)
  w.selected = ['osc']
  expect(w.saveParams()).toEqual({ params: 0, nodes: 0 })
  expect(w.code).toBe(CODE)
  w.selected = []
  expect(w.saveParams()).toEqual({ params: 1, nodes: 1 })
  expect(w.code).toContain('gain: 0.7')
  expect(w.pen).toBe(false)
  expect(w.saveParams()).toEqual({ params: 0, nodes: 0 })
  w.undo()
  expect(w.code).toBe(CODE)
})
