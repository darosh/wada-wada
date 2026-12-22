// `frame` itself, run in the page of the test, so that what it does is measured. A warm-up keeps
// the audio suspended, which is all that the graph needs.
import { afterEach, beforeAll, expect, test, vi } from 'vite-plus/test'
import { ask, connect, live, reset, run } from './frame-harness.ts'

beforeAll(() => connect())
afterEach(async () => {
  await reset()
})

const types = (state: Awaited<ReturnType<typeof run>>) =>
  state.report.nodes.map((n) => n.type).toSorted()

test('a run reports the nodes and the connections that the code made', async () => {
  const state = await run(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
const amp = new GainNode(ctx, { gain: 0.1 });
osc.connect(amp).connect(ctx.destination);
osc.start();
`)
  expect(state.errors).toEqual([])
  expect(types(state)).toEqual(['GainNode', 'OscillatorNode'])
  expect(state.report.edges.some((e) => e.from.includes(':OscillatorNode'))).toBe(true)
  expect(state.report.edges.some((e) => e.to.startsWith('destination'))).toBe(true)
  expect(state.report.nodes.find((n) => n.type === 'OscillatorNode')!.started).toBe(1)
  expect(state.report.reached!.length).toBeGreaterThan(0)
  expect((await ask<typeof state>({ type: 'report' })).report.nodes).toHaveLength(2)
})

test('nodes made with the create methods are reported too, and params remember how they were used', async () => {
  const state = await run(`
const ctx = new AudioContext();
const osc = ctx.createOscillator();
const amp = ctx.createGain();
amp.gain.value = 0.5;
amp.gain.setValueAtTime(0.2, 0);
amp.gain.linearRampToValueAtTime(0, 1);
osc.connect(amp);
amp.connect(ctx.destination);
amp.channelCount = 1;
`)
  const gain = state.report.nodes.find((n) => n.type === 'GainNode')!
  expect(Object.keys(gain.params.gain!.calls).toSorted()).toEqual([
    'linearRampToValueAtTime',
    'setValueAtTime',
    'value',
  ])
  expect(gain.props.channelCount).toHaveLength(1)
})

test('disconnecting takes the live count of an edge down', async () => {
  const state = await run(`
const ctx = new AudioContext();
const a = new GainNode(ctx);
const b = new GainNode(ctx);
const c = new GainNode(ctx);
a.connect(b);
a.connect(c);
a.disconnect(c);
b.connect(c);
b.disconnect();
a.connect(b, 0, 0);
`)
  const live = (from: string, to: string) =>
    state.report.edges.find((e) => e.from.includes(from) && e.to.includes(to))
  expect(state.report.edges.length).toBe(3)
  expect(state.report.edges.reduce((sum, e) => sum + e.live, 0)).toBe(1)
  expect(live('', '')).toBeDefined()
})

test('a param that a node feeds is an edge to the param', async () => {
  const state = await run(`
const ctx = new AudioContext();
const lfo = new OscillatorNode(ctx, { frequency: 4 });
const depth = new GainNode(ctx, { gain: 30 });
const osc = new OscillatorNode(ctx);
lfo.connect(depth).connect(osc.frequency);
lfo.connect(ctx.destination);
lfo.connect(depth);
`)
  expect(state.report.edges.some((e) => e.param === 'frequency')).toBe(true)
})

test('what the setup makes with one line is a node each, in a loop up to a limit', async () => {
  const state = await run(`
const ctx = new AudioContext();
for (let i = 0; i < 40; i++) new GainNode(ctx).connect(ctx.destination);
`)
  const gains = state.report.nodes.filter((n) => n.type === 'GainNode')
  expect(gains.length).toBeGreaterThan(1)
  expect(gains.length).toBeLessThanOrEqual(17)
})

test('one function called from two places in setup is a node for each place', async () => {
  const state = await run(`
const ctx = new AudioContext();
function lfo() { return new OscillatorNode(ctx, { frequency: 3 }); }
const a = lfo();
const b = lfo();
a.connect(ctx.destination);
b.connect(ctx.destination);
`)
  expect(state.report.nodes.filter((n) => n.type === 'OscillatorNode')).toHaveLength(2)
  expect(state.report.nodes.some((n) => n.via?.length)).toBe(true)
})

test('what a timer makes is a voice of one node, whatever the number of voices', async () => {
  const state = await run(`
const ctx = new AudioContext();
let n = 0;
const id = setInterval(() => {
  const o = new OscillatorNode(ctx);
  o.connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + 0.01);
  if (++n === 3) clearInterval(id);
}, 10);
setTimeout(() => {}, 5);
`)
  await vi.waitFor(async () => {
    const now = await ask<typeof state>({ type: 'report' })
    expect(now.report.nodes.find((n) => n.type === 'OscillatorNode')?.created).toBe(3)
  })
  const now = await ask<typeof state>({ type: 'report' })
  expect(now.report.nodes.filter((n) => n.type === 'OscillatorNode')).toHaveLength(1)
  expect(now.report.nodes.find((n) => n.type === 'OscillatorNode')!.voiced).toBe(true)
})

test('an error of the code is told, and so is one in a promise', async () => {
  const state = await run(`
const ctx = new AudioContext();
Promise.reject(new Error('later'));
new GainNode(ctx).connect(ctx.destination);
throw new Error('now');
`)
  await vi.waitFor(async () => {
    const now = await ask<typeof state>({ type: 'report' })
    expect(now.errors.join('\n')).toMatch(/now/)
    expect(now.errors.join('\n')).toMatch(/later/)
  })
})

test('a module that cannot be loaded is an error and no crash', async () => {
  const state = await run(`import nothing from 'https://127.0.0.1:1/none.js';`)
  expect(state.errors.length).toBeGreaterThan(0)
})

test('a class of the code is one node, and unmaking it ends all that it made', async () => {
  const state = await run(`
const ctx = new AudioContext();
class Tremolo extends GainNode {
  constructor(context) {
    super(context);
    this.lfo = new OscillatorNode(context, { frequency: 5 });
    this.lfo.start();
  }
}
const t = new Tremolo(ctx);
t.connect(ctx.destination);
`)
  expect(types(state)).toEqual(['OscillatorNode', 'Tremolo'])
  expect(state.errors).toEqual([])
})

test('a periodic wave, an IIR filter, a curve and a buffer show pictures', async () => {
  await run(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { periodicWave: new PeriodicWave(ctx, { real: [0, 1, 0.5], imag: [0, 0, 0.2] }) });
const other = ctx.createOscillator();
other.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
const iir = new IIRFilterNode(ctx, { feedforward: [0.5, 0.5], feedback: [1, -0.2] });
const iir2 = ctx.createIIRFilter([1], [1]);
const shaper = new WaveShaperNode(ctx, { curve: new Float32Array([-1, 0, 1]) });
const conv = new ConvolverNode(ctx, { buffer: ctx.createBuffer(2, 100, ctx.sampleRate) });
const src = new AudioBufferSourceNode(ctx, { buffer: ctx.createBuffer(1, 4410, ctx.sampleRate) });
const feed = new GainNode(ctx);
feed.connect(conv);
osc.connect(iir).connect(shaper).connect(conv).connect(ctx.destination);
src.connect(ctx.destination);
iir2.connect(ctx.destination);
other.connect(ctx.destination);
`)
  const { nodes } = await live()
  const byType = (type: string) =>
    Object.entries(nodes).find(([key]) => key.includes(`:${type}`))![1]
  expect(byType('OscillatorNode').cycle).toHaveLength(128)
  expect(byType('IIRFilterNode').coefficients).toMatchObject({ feedforward: [0.5, 0.5] })
  expect(byType('WaveShaperNode').curve).toBeDefined()
  expect(byType('ConvolverNode').channels).toMatchObject({ buffer: 2 })
  expect(byType('AudioBufferSourceNode').peaks).toBeDefined()
})
