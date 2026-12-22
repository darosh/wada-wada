// A context that the browser holds back is offered as a button inside the frame. Like `blocked`,
// it needs a page that was never clicked, so it has a file of its own.
import { expect, test } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { ask, connect, live, reset, run } from './frame-harness.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const clicked = window.top!.navigator.userActivation.hasBeenActive

test.skipIf(clicked)('a held back context is blocked, the button resumes it', async () => {
  await connect()
  await run(
    `const ctx = new AudioContext();
new OscillatorNode(ctx).connect(ctx.destination);`,
    { warmup: false },
  )
  await sleep(1300)
  const first = await live()
  expect(first.blocked).toBe(true)
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Tap to enable sound',
  )!
  expect(button).toBeDefined()
  // asked again, it is the same button
  await live()
  expect(document.querySelectorAll('button')).toHaveLength(1)
  await userEvent.click(button)
  await sleep(300)
  expect((await live()).contexts[0]!.state).toBe('running')
  await ask({ type: 'resume' })
  await reset()
  expect(document.body.textContent).not.toContain('Tap to enable sound')
})
