// A browser may keep audio suspended until a click in the frame that plays it, as
// Safari does with "Stop Media with Sound". The sandbox then shows a button to tap.
import { userEvent } from 'vite-plus/test/browser/context'
import { expect, test } from 'vite-plus/test'
import { createSandbox, type Sandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'

const SOURCE = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx)
osc.connect(ctx.destination)
osc.start()
`

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const frameOf = () =>
  document.querySelector<HTMLIFrameElement>('iframe[title="wada-wada sandbox"]')!
const faceOf = () => document.querySelector('.wada-unlock')
const states = async (sandbox: Sandbox) => {
  const { blocked, contexts } = await sandbox.live()
  return { blocked, states: contexts.map((c) => c.state) }
}

// Audio is held back only in a page that was never clicked. A rerun in watch mode keeps
// the page of the run before, and so does a test file that ran after one with clicks.
const clicked = window.top!.navigator.userActivation.hasBeenActive

// the first two have to come first in the file, and the second needs the first
test.skipIf(clicked)(
  'audio that may not start is offered as a button, and a tap starts it',
  async () => {
    const sandbox = createSandbox(SOURCE)
    await sandbox.run()
    await sleep(1300)
    expect(await states(sandbox)).toEqual({ blocked: true, states: ['suspended'] })
    // the page draws the button, and the frame lies over it unseen to take the tap
    expect(frameOf().style.opacity).toBe('0')
    expect(faceOf()?.textContent).toBe('Tap to enable sound')
    expect(frameOf().getBoundingClientRect()).toEqual(faceOf()!.getBoundingClientRect())
    await userEvent.click(frameOf())
    await sleep(300)
    expect(await states(sandbox)).toEqual({ blocked: false, states: ['running'] })
    expect(faceOf()).toBeNull()
    expect(frameOf().getBoundingClientRect().width).toBe(1)
    // the keys of the app must not end up in the frame that was tapped
    expect(document.activeElement).not.toBe(frameOf())
    sandbox.dispose()
  },
)

// as the app does it, with no `keep`
test.skipIf(clicked)('a frame that took a tap stays for every later run', async () => {
  const frame = frameOf()
  for (let n = 0; n < 2; n++) {
    const sandbox = createSandbox(SOURCE)
    await sandbox.run()
    await sleep(1300)
    expect(frameOf()).toBe(frame)
    expect(await states(sandbox)).toEqual({ blocked: false, states: ['running'] })
    sandbox.dispose()
  }
})

test('a context that the code suspends itself is not blocked', async () => {
  const sandbox = createSandbox(`${SOURCE}ctx.suspend()\n`)
  await fromClick(() => sandbox.run())
  await sleep(1300)
  expect(await states(sandbox)).toEqual({ blocked: false, states: ['suspended'] })
  expect(faceOf()).toBeNull()
  sandbox.dispose()
})

test('a warm-up is never blocked', async () => {
  const sandbox = createSandbox(SOURCE, { warmup: true })
  await sandbox.run()
  await sleep(1300)
  expect((await sandbox.live()).blocked).toBe(false)
  sandbox.dispose()
})
