// A render that the page steps: it goes where it is told, and the output of it is heard by a tap of the system.
import { afterEach, expect, test } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

const sandboxes: Sandbox[] = []
afterEach(() => {
  for (const sandbox of sandboxes.splice(0)) sandbox.dispose()
})

const TONE = `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const amp = new GainNode(ctx, { gain: 0.5 });
osc.connect(amp).connect(ctx.destination);
osc.start();
`

async function stepped(code: string) {
  const sandbox = await fromClick(() => {
    const made = createSandbox(code, { offline: true, offlineStep: true, offlineOutput: true })
    sandboxes.push(made)
    return made
  })
  const result = await sandbox.run()
  return { sandbox, result }
}

/** Everything that the output tap heard so far, left and right alternating, and then ends the tap. */
async function heard(sandbox: Sandbox) {
  const blocks: Float32Array[] = []
  for (const action of ['drain', 'stop'] as const)
    blocks.push(...(await sandbox.record(action)).chunks)
  const all = new Float32Array(blocks.reduce((sum, b) => sum + b.length, 0))
  let at = 0
  for (const block of blocks) {
    all.set(block, at)
    at += block.length
  }
  return all
}

test('the render does not move until it is advanced', async () => {
  const { sandbox } = await stepped(TONE)
  await new Promise((r) => setTimeout(r, 400))
  const { seconds } = await sandbox.advance(0.01)
  // 441 frames, up to the quantum after
  expect(seconds).toBe(512 / 44100)
})

test('advance stops on the quantum at or after the request', async () => {
  const { sandbox } = await stepped(TONE)
  expect((await sandbox.advance(0.1)).seconds).toBe(4480 / 44100)
  // already past: it does not go back
  expect((await sandbox.advance(0.05)).seconds).toBe(4480 / 44100)
})

test('2 s of render are 88320 frames of output, as heard', async () => {
  const { sandbox } = await stepped(TONE)
  await sandbox.advance(2)
  const all = await heard(sandbox)
  expect(all.length / 2).toBe(88320)
  let peak = 0
  for (const v of all) peak = Math.max(peak, Math.abs(v))
  expect(peak).toBeGreaterThan(0.3)
})

test('two advances of 0.5 s are the samples of one of 1 s', async () => {
  const one = await stepped(TONE)
  await one.sandbox.advance(0.5)
  await one.sandbox.advance(1)
  const two = await stepped(TONE)
  await two.sandbox.advance(1)
  const a = await heard(one.sandbox)
  const b = await heard(two.sandbox)
  expect(a.length).toBe(b.length)
  expect(a).toEqual(b)
})

test('a timer due inside an advance runs in it, in order, and not before', async () => {
  const { sandbox } = await stepped(`${TONE}
let log = '';
setTimeout(() => { log += 'b'; /** @info log */ console.info(log) }, 150);
setTimeout(() => { log += 'a'; /** @info log */ console.info(log) }, 100);
`)
  await sandbox.advance(0.05)
  expect((await sandbox.live()).says.log).toBeUndefined()
  await sandbox.advance(0.2)
  expect((await sandbox.live()).says.log).toBe('ab')
})

test('done says when no take and no timeout is waiting', async () => {
  const { sandbox } = await stepped(`${TONE}\nsetTimeout(() => {}, 500);`)
  expect((await sandbox.advance(0.2)).done).toBe(false)
  expect((await sandbox.advance(0.6)).done).toBe(true)
})
