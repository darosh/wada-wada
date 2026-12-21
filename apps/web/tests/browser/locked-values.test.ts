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
