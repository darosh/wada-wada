// What the 3D view locks of the values of nodes.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import type { Editor } from '../../src/edits.ts'
import { lockedValues } from '../../src/locked-values.ts'
import { Session } from '../../src/session.svelte.ts'

const CODE = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

let session: Session | undefined
afterEach(() => session?.stop())

test('a waveform can be changed also while nothing plays', async () => {
  const made = (session = new Session())
  await fromClick(() => void made.run(CODE, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  const editor = { document: CODE } as Editor
  expect(lockedValues(made, editor).osc).not.toContain('type')
  made.stop()
  expect(lockedValues(made, editor).osc).not.toContain('type')
}, 30_000)

test('a parameter slider is off without a target, or with one that the code drives', async () => {
  const code = `const ctx = new AudioContext();
const level = new GainNode(ctx);
level.gain.setValueAtTime(0.5, 0);
level.connect(ctx.destination);

/* @wada
{
  "sliders": {
    "loose": {},
    "driven": {"to":"level","param":"gain"}
  }
}
*/
`
  const made = (session = new Session())
  await made.warmup(code)
  const off = lockedValues(made, { document: code } as Editor)
  expect(off['slider:loose']).toEqual(['value'])
  expect(off['slider:driven']).toEqual(['value'])
}, 30_000)

test('the device of an input or an output is not locked by how the code makes its node', async () => {
  // made by an assignment, which has no declaration to write a value to
  const code = `let ctx;
ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(ctx.destination);
`
  const made = (session = new Session())
  await made.warmup(code)
  const off = lockedValues(made, { document: code } as Editor)
  expect(off.destination).not.toContain('device')
  expect(lockedValues(made, undefined).destination).not.toContain('device')
}, 30_000)
