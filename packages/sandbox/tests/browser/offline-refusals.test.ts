// What cannot be rendered offline is refused, with its line, and nothing is saved.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type OfflineEvent, type Sandbox, type TakeEvent } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const TAKE = `
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx); osc.start();
recorder(ctx, osc).record('x', { at: 0, seconds: 0.5 });
`

async function render(code: string, offline = true) {
  const takes: TakeEvent[] = []
  const events: OfflineEvent[] = []
  await fromClick(() => {
    sandbox = createSandbox(code, { offline })
    sandbox.onTake((t) => takes.push(t))
    sandbox.onOffline((e) => events.push(e))
    return sandbox.run()
  })
  if (offline)
    await vi.waitFor(() => expect(events.some((e) => e.phase !== 'rendering')).toBe(true), {
      timeout: 10_000,
    })
  return { takes, events }
}

// each call is on line 7 of the code (the template starts with a newline)
const CASES: [string, string][] = [
  ['requestAnimationFrame', `requestAnimationFrame(() => {});`],
  ['getUserMedia', `navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {});`],
  ['requestMIDIAccess', `navigator.requestMIDIAccess?.()?.catch(() => {});`],
  ['a media element', `new Audio().play().catch(() => {});`],
  ['a second AudioContext', `new AudioContext();`],
  ['an AudioContext with options', `new AudioContext({ latencyHint: 'playback' });`],
]

for (const [name, call] of CASES)
  test(`${name} is refused with its line, and nothing is saved`, async () => {
    const { events, takes } = await render(`${TAKE}\n${call}\n`)
    const last = events.at(-1)!
    expect(last.phase).toBe('refused')
    expect(last.reasons!.join('\n')).toMatch(/not rendered offline \(line 7\)/)
    expect(takes).toHaveLength(0)
  })

test('two refusals in one script are both listed', async () => {
  const { events } = await render(
    `${TAKE}\nrequestAnimationFrame(() => {});\nnew AudioContext();\n`,
  )
  expect(events.at(-1)!.reasons).toHaveLength(2)
})

test('a refusal from a timer, later in the render, ends it as refused', async () => {
  const { events } = await render(
    `${TAKE}\nsetTimeout(() => requestAnimationFrame(() => {}), 100);\n`,
  )
  expect(events.at(-1)!.phase).toBe('refused')
})

test('the same calls in a live run are untouched', async () => {
  const { events } = await render(`${TAKE}\nrequestAnimationFrame(() => {});\n`, false)
  expect(events).toHaveLength(0)
  const { errors } = await sandbox!.snapshot()
  expect(errors).toEqual([])
})
