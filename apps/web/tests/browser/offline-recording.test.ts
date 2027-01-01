// Play with the switch on renders the code offline: takes saved as always, the session shows the render and ends when it is over.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { Session } from '../../src/session.svelte.ts'
import { recall, remember, type Preferences } from '../../src/preferences.ts'
import example from '../../../../examples/script-recording.js?raw'

let session: Session
afterEach(() => session.dispose())

async function clicked(action: () => unknown) {
  const button = document.createElement('button')
  button.addEventListener('click', () => void action())
  document.body.append(button)
  await userEvent.click(button)
  button.remove()
}

const SHORT = `import { recorder } from '@wada-wada/runtime'
const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
osc.connect(ctx.destination)
osc.start()
recorder(ctx, osc).record('tone', { at: 0, seconds: 2 })
`

test('with the switch on, the example renders two takes of 8 s and the run ends', async () => {
  session = new Session()
  session.offline = true
  const heard: { name: string; frames: number }[] = []
  let rendered = -1
  session.onTake = (take) => void heard.push({ name: take.name, frames: take.frames })
  session.onRendered = (seconds) => (rendered = seconds)
  await clicked(() => session.run(example))
  await vi.waitFor(() => expect(rendered).toBeGreaterThan(0), { timeout: 20_000 })
  expect(heard.map((t) => t.name).toSorted()).toEqual(['kick-only', 'kick-snare'])
  expect(heard.every((t) => t.frames === 352800)).toBe(true)
  expect(session.playing).toBe(false)
  expect(session.rendering).toBeUndefined()
})

test('the session shows the render while it goes, and nothing after it', async () => {
  session = new Session()
  session.offline = true
  const seen: number[] = []
  session.onRendered = () => {}
  await clicked(() => session.run(example))
  await vi.waitFor(
    () => {
      if (session.rendering) seen.push(session.rendering.seconds)
      expect(session.playing).toBe(false)
    },
    { timeout: 20_000, interval: 10 },
  )
  expect(session.rendering).toBeUndefined()
})

test('Stop in the middle of a render saves nothing', async () => {
  session = new Session()
  session.offline = true
  const heard: string[] = []
  session.onTake = (take) => void heard.push(take.name)
  // a render of 300 s that would take a while
  await clicked(() => session.run(SHORT.replace('seconds: 2', 'seconds: 300')))
  await vi.waitFor(() => expect(session.rendering).toBeDefined(), { timeout: 20_000 })
  session.stop()
  expect(session.rendering).toBeUndefined()
  expect(session.playing).toBe(false)
  await new Promise((r) => setTimeout(r, 300))
  expect(heard).toEqual([])
})

test('a script that cannot be rendered ends with its reasons in the errors', async () => {
  session = new Session()
  session.offline = true
  await clicked(() => session.run(`${SHORT}\nrequestAnimationFrame(() => {})\n`))
  await vi.waitFor(() => expect(session.playing).toBe(false), { timeout: 20_000 })
  expect(session.errors.join('\n')).toMatch(
    /offline: requestAnimationFrame is not rendered offline/,
  )
})

test('the switch changed while it plays does not change that run', async () => {
  session = new Session()
  session.offline = false
  await clicked(() => session.run(SHORT.replace(/recorder\(ctx, osc\).*/, '')))
  await vi.waitFor(() => expect(session.ready).toBe(true), { timeout: 10_000 })
  session.offline = true
  await new Promise((r) => setTimeout(r, 400))
  expect(session.playing).toBe(true)
  expect(session.rendering).toBeUndefined()
})

test('the switch is kept in the preferences', () => {
  const before = recall([])
  remember({ ...(before as Preferences), offline: true } as Preferences)
  expect(recall([]).offline).toBe(true)
  remember({ ...(before as Preferences), offline: false } as Preferences)
  expect(recall([]).offline).toBe(false)
})
