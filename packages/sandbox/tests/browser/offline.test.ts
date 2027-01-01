// A script rendered offline: the same code, on the time of the render.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type OfflineEvent, type Sandbox, type TakeEvent } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

async function render(code: string, options: { offlineLimit?: number } = {}) {
  const takes: TakeEvent[] = []
  const events: OfflineEvent[] = []
  const started = performance.now()
  const result = await fromClick(() => {
    sandbox = createSandbox(code, { offline: true, ...options })
    sandbox.onTake((t) => takes.push(t))
    sandbox.onOffline((e) => events.push(e))
    return sandbox.run()
  })
  await vi.waitFor(() => expect(events.some((e) => e.phase !== 'rendering')).toBe(true), {
    timeout: 20_000,
  })
  return { takes, events, result, wall: performance.now() - started }
}

const samples = (take: TakeEvent) => take.blocks.flatMap((b) => [...b])
const peak = (take: TakeEvent) => {
  let high = 0
  for (const block of take.blocks) for (const v of block) high = Math.max(high, Math.abs(v))
  return high
}

const CLOCK = (cycles: number) => `
import { Clock, play, recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx, { cps: 0.5 });
const bus = new GainNode(ctx);
bus.connect(ctx.destination);
const tone = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 330 });
  const env = new GainNode(ctx, { gain: 0.8 });
  env.gain.setValueAtTime(0.8, time);
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
  osc.connect(env).connect(bus);
  osc.start(time);
  osc.stop(time + 0.3);
};
play("[ k ~ k ~ ]", { k: tone }, { clock });
recorder(ctx, bus).record("clock", { clock, cycles: ${cycles} });
`

const HAND = `
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const bus = new GainNode(ctx);
bus.connect(ctx.destination);
const tone = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 330 });
  const env = new GainNode(ctx, { gain: 0.8 });
  env.gain.setValueAtTime(0.8, time);
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
  osc.connect(env).connect(bus);
  osc.start(time);
  osc.stop(time + 0.3);
};
// ticks of 25 ms, a look ahead of 0.1 s, the pattern of "[ k ~ k ~ ]" on a cycle of 2 s
let next = 0;
const tick = () => {
  while (next < ctx.currentTime + 0.1) { if (Math.round(next * 1000) % 1000 === 0) tone(next); next += 0.5; }
};
setInterval(tick, 25);
recorder(ctx, bus).record("hand", { at: 0, seconds: 8 });
`

test('an 8 s clock patch renders 352800 frames in well under its length', async () => {
  const { takes, events, wall } = await render(CLOCK(4))
  expect(events.at(-1)).toMatchObject({ phase: 'done' })
  expect(takes).toHaveLength(1)
  expect(takes[0]!.name).toBe('clock')
  expect(takes[0]!.frames).toBe(352800)
  expect(wall).toBeLessThan(6000)
  expect(peak(takes[0]!)).toBeGreaterThan(0.1)
})

test('two renders of one script are sample-identical', async () => {
  const one = await render(CLOCK(2))
  sandbox?.dispose()
  const two = await render(CLOCK(2))
  expect(samples(two.takes[0]!)).toEqual(samples(one.takes[0]!))
})

test('a script with its own setInterval scheduler renders sound, to the same length', async () => {
  const { takes, events } = await render(HAND)
  expect(events.at(-1)).toMatchObject({ phase: 'done' })
  expect(takes[0]!.frames).toBe(352800)
  expect(peak(takes[0]!)).toBeGreaterThan(0.1)
})

test('resume, close, state and baseLatency work in the script', async () => {
  const { events, takes } = await render(`
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
await ctx.resume();
if (ctx.state !== 'running' || ctx.baseLatency !== 0) throw new Error('not like an AudioContext');
const osc = new OscillatorNode(ctx); osc.start();
recorder(ctx, osc).record('x', { at: 0, seconds: 0.5 });
`)
  expect(events.at(-1)).toMatchObject({ phase: 'done' })
  expect(takes[0]!.frames).toBe(22050)
})

test('a script with no take is refused with "nothing to render"', async () => {
  const { events, takes } = await render(
    `const ctx = new AudioContext(); new OscillatorNode(ctx).start();`,
  )
  expect(events.at(-1)).toMatchObject({ phase: 'refused' })
  expect(events.at(-1)!.reasons!.join()).toContain('nothing to render')
  expect(takes).toHaveLength(0)
})

test('the end of the render is reported with its seconds', async () => {
  const { events } = await render(CLOCK(1))
  const last = events.at(-1)!
  expect(last.phase).toBe('done')
  expect(last.seconds).toBeGreaterThanOrEqual(2)
  expect(last.seconds).toBeLessThan(2.5)
})

test('a timer that starts a later take keeps the render going', async () => {
  const { takes, events } = await render(`
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx); osc.start();
const rec = recorder(ctx, osc);
rec.record('early', { at: 0, seconds: 0.5 });
setTimeout(() => rec.record('late', { seconds: 0.5 }), 3000);
`)
  expect(events.at(-1)).toMatchObject({ phase: 'done' })
  expect(takes.map((t) => t.name).toSorted()).toEqual(['early', 'late'])
  const late = takes.find((t) => t.name === 'late')!
  expect(late.firstFrame / 44100).toBeGreaterThan(2.99)
  expect(late.firstFrame / 44100).toBeLessThan(3.1)
})

test('a take with no length is an error of the script, and nothing is saved', async () => {
  const { events, takes } = await render(`
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx); osc.start();
recorder(ctx, osc).start('open');
`)
  expect(takes).toHaveLength(0)
  expect(events.at(-1)!.phase).toBe('refused')
})

test('leaving a render in the middle saves nothing and does not wait', async () => {
  const takes: TakeEvent[] = []
  await fromClick(() => {
    sandbox = createSandbox(CLOCK(60), { offline: true })
    sandbox.onTake((t) => takes.push(t))
    return sandbox.run()
  })
  const left = performance.now()
  sandbox!.dispose()
  sandbox = undefined
  expect(performance.now() - left).toBeLessThan(500)
  await new Promise((r) => setTimeout(r, 300))
  expect(takes).toHaveLength(0)
})
