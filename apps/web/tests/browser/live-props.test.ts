// A property written as a string in the code, such as the waveform, changes on what plays.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const CODE = `const ctx = new AudioContext();
const mode = 'sine';
const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 220 });
const other = new OscillatorNode(ctx, { type: mode, frequency: 110 });
const filter = new BiquadFilterNode(ctx);
filter.type = "lowpass";
osc.connect(filter).connect(ctx.destination);
osc.start();
other.start();
`

let session: Session | undefined
afterEach(() => session?.stop())

async function playing() {
  const made = (session = new Session())
  const w = new Workspace(made, CODE)
  await fromClick(() => void made.run(CODE, false, true))
  await vi.waitFor(() => expect(made.live.osc?.settings.type?.value).toBe('sine'), 10_000)
  return { made, w, restarts: made.restarts }
}

test('a type in a constructor and one assigned are set on what plays, and undone there', async () => {
  const { made, w, restarts } = await playing()
  expect(w.apply({ type: 'setProp', node: 'osc', prop: 'type', value: 'sawtooth' })).toBe(true)
  await vi.waitFor(() => expect(made.live.osc?.settings.type?.value).toBe('sawtooth'), 5000)
  expect(w.apply({ type: 'setProp', node: 'filter', prop: 'type', value: 'highpass' })).toBe(true)
  await vi.waitFor(() => expect(made.live.filter?.settings.type?.value).toBe('highpass'), 5000)
  expect(w.undo()).toBe(true)
  await vi.waitFor(() => expect(made.live.filter?.settings.type?.value).toBe('lowpass'), 5000)
  expect(made.restarts).toBe(restarts)
  expect(made.pending).toBe(false)
}, 60_000)

test('a string that other code reads runs the document again', async () => {
  const { made, w, restarts } = await playing()
  expect(w.setSource(CODE.replace("mode = 'sine'", "mode = 'square'"))).toEqual({ ok: true })
  await vi.waitFor(() => expect(made.restarts).toBe(restarts + 1), 5000)
}, 60_000)

test('a value that the browser does not take runs the document again', async () => {
  const { made, w, restarts } = await playing()
  expect(w.setSource(CODE.replace("type: 'sine', frequency", "type: 'sinx', frequency"))).toEqual({
    ok: true,
  })
  await vi.waitFor(() => expect(made.restarts).toBe(restarts + 1), 5000)
}, 60_000)

test('a string that the code writes again and again runs the document again', async () => {
  const code = `const ctx = new AudioContext();
const filter = new BiquadFilterNode(ctx);
setInterval(() => { filter.type = 'lowpass' }, 50);
filter.connect(ctx.destination);
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await fromClick(() => void made.run(code, false, true))
  await vi.waitFor(() => expect(made.live.filter?.settings.type?.value).toBe('lowpass'), 10_000)
  const restarts = made.restarts
  expect(w.setSource(code.replace('lowpass', 'highpass'))).toEqual({ ok: true })
  await vi.waitFor(() => expect(made.restarts).toBe(restarts + 1), 10_000)
  await vi.waitFor(() => expect(made.live.filter?.settings.type?.value).toBe('highpass'), 10_000)
}, 60_000)

test('a type line that undo takes out sets the type back, and it can be set again', async () => {
  const code = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await fromClick(() => void made.run(code, false, true))
  const type = (value: string) =>
    vi.waitFor(() => expect(made.live.osc?.settings.type?.value).toBe(value), 5000)
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  const restarts = made.restarts
  for (const value of ['square', 'triangle']) {
    expect(w.apply({ type: 'setProp', node: 'osc', prop: 'type', value })).toBe(true)
    await type(value)
    await vi.waitFor(() => expect(made.ready).toBe(true), 5000)
    expect(w.undo()).toBe(true)
    await type('sine')
    await vi.waitFor(() => expect(made.ready).toBe(true), 5000)
  }
  expect(made.restarts).toBe(restarts)
  expect(made.graph.nodes.find((n) => n.id === 'osc')!.props).toEqual({})
  expect(made.errors).toEqual([])
}, 60_000)

test('a property goes back to what it was: from the constructor, or the default', async () => {
  const code = `const ctx = new AudioContext();
const shaper = new WaveShaperNode(ctx);
const given = new WaveShaperNode(ctx, { oversample: '2x' });
shaper.connect(given).connect(ctx.destination);
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await fromClick(() => void made.run(code, false, true))
  const is = (node: string, value: string) =>
    vi.waitFor(() => expect(made.live[node]?.settings.oversample?.value).toBe(value), 5000)
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  const restarts = made.restarts
  for (const [node, was] of [
    ['shaper', 'none'],
    ['given', '2x'],
  ] as const) {
    await is(node, was)
    expect(w.apply({ type: 'setProp', node, prop: 'oversample', value: '4x' })).toBe(true)
    await is(node, '4x')
    await vi.waitFor(() => expect(made.ready).toBe(true), 5000)
    expect(w.undo()).toBe(true)
    await is(node, was)
    await vi.waitFor(() => expect(made.ready).toBe(true), 5000)
  }
  expect(made.restarts).toBe(restarts)
  expect(made.errors).toEqual([])
}, 60_000)

test('a property that is a number is heard when changed, and when undo changes it back', async () => {
  const code = `const ctx = new AudioContext();
const an = new AnalyserNode(ctx);
an.connect(ctx.destination);
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await fromClick(() => void made.run(code, false, true))
  const is = (value: number) =>
    vi.waitFor(() => expect(made.live.an?.settings.fftSize?.value).toBe(value), 5000)
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const restarts = made.restarts
  for (const value of [4096, 8192]) {
    expect(w.apply({ type: 'setProp', node: 'an', prop: 'fftSize', value }, 'agent')).toBe(true)
    await is(value)
    await ready()
  }
  expect(w.undo()).toBe(true)
  await is(4096)
  await ready()
  expect(w.undo()).toBe(true)
  await is(2048)
  expect(made.pending).toBe(false)
  expect(made.restarts).toBe(restarts)
  expect(made.errors).toEqual([])
}, 60_000)
