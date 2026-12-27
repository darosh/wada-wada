// An agent reads and drives the transports of the code.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { act } from '../../src/agent/act.ts'
import { snapshot } from '../../src/agent/snapshot.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

const CODE = `import { createTransport } from 'https://darosh.github.io/wada-wada/runtime.min.js'
const ctx = new AudioContext()
/** @transport */
const song = createTransport(ctx, { bpm: 90, signature: [3, 4] })
`

async function start() {
  session = new Session()
  const w = new Workspace(session, CODE)
  const result = await fromClick(() => act(w, { steps: [{ action: 'run' }] }))
  if (!result.ok) throw new Error(result.error.message)
  await vi.waitFor(() => expect(session!.live['transport:song']?.transport).toBeDefined())
  return w
}

const read = (w: Workspace) => {
  const shot = snapshot(w)
  if (!shot.ok) throw new Error(shot.error.message)
  return shot.nodes.find((n) => n.id === 'transport:song')?.transport
}

test('the snapshot says what a transport does, and a step plays it, stops it and sets its tempo', async () => {
  const w = await start()
  expect(read(w)).toMatchObject({ playing: false, bpm: 90, signature: [3, 4] })

  const played = await act(w, { steps: [{ action: 'transport', node: 'song', state: 'play' }] })
  expect(played).toMatchObject({ ok: true, steps: [{ ok: true, changed: ['transport:song'] }] })
  await vi.waitFor(() => expect(read(w)?.playing).toBe(true))

  await act(w, { steps: [{ action: 'transport', node: 'song', bpm: 140 }] })
  await vi.waitFor(() => expect(read(w)?.bpm).toBe(140))

  await act(w, { steps: [{ action: 'transport', node: 'song', state: 'stop' }] })
  await vi.waitFor(() => expect(read(w)?.playing).toBe(false))
  // the code is as it was: the tempo is the one of the run
  expect(w.code).toBe(CODE)
})

test('a step on a transport needs a state or a tempo, in range, and a node that is a transport', async () => {
  const w = await start()
  const run = async (step: object) => {
    const r = await act(w, { steps: [step as never] })
    return r.ok ? r.steps[0] : r
  }
  expect(await run({ action: 'transport', node: 'song' })).toMatchObject({ ok: false })
  expect(await run({ action: 'transport', node: 'song', bpm: 900 })).toMatchObject({ ok: false })
  expect(await run({ action: 'transport', node: 'ctx' })).toMatchObject({ ok: false })
})
