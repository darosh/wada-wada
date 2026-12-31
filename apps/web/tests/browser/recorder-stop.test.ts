// A take of a recorder of the code ends with the run: stopping the engine leaves no take on in what is shown.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { Session } from '../../src/session.svelte.ts'

const CODE = `import { recorder } from '@wada-wada/runtime'
const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
osc.connect(ctx.destination)
osc.start()
const rec = recorder(ctx, osc)
rec.start('long')
`

let session: Session
afterEach(() => session.dispose())

async function clicked(action: () => unknown) {
  const button = document.createElement('button')
  button.addEventListener('click', () => void action())
  document.body.append(button)
  await userEvent.click(button)
  button.remove()
}

const open = () => Object.values(session.live).flatMap((n) => n.recorder?.open ?? [])

test('stopping the engine shows no take on, and saves the one that was on', async () => {
  session = new Session()
  const heard: string[] = []
  session.onTake = (take) => void heard.push(take.name)
  await clicked(() => session.run(CODE))
  await vi.waitFor(() => expect(open()).toEqual(['long']), { timeout: 10_000 })
  session.stop()
  expect(open()).toEqual([])
  await vi.waitFor(() => expect(heard).toEqual(['long']))
})

test('a run with the recorders switched off makes no take', async () => {
  session = new Session()
  session.recorders = false
  const heard: string[] = []
  session.onTake = (take) => void heard.push(take.name)
  await clicked(() => session.run(CODE))
  await vi.waitFor(() => expect(session.ready).toBe(true), { timeout: 10_000 })
  await new Promise((r) => setTimeout(r, 500))
  expect(open()).toEqual([])
  session.stop()
  await new Promise((r) => setTimeout(r, 300))
  expect(heard).toEqual([])
})
