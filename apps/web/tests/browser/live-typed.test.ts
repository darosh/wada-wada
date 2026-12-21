import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

const code = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
const gain = new GainNode(ctx, { gain: 0.2 });
osc.connect(gain);
gain.connect(ctx.destination);
osc.start();
`

async function playing() {
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const param = (node: string, name: string, value: number) =>
    vi.waitFor(() => expect(made.live[node]?.params[name]?.value).toBeCloseTo(value), 5000)
  return { made, w, ready, param }
}

test('typed code is applied when asked, without a restart where it needs none', async () => {
  const { made, w, ready, param } = await playing()
  const runs = made.restarts
  // as the editor does: nothing happens to what plays
  w.code = code.replace('frequency: 220', 'frequency: 330')
  await new Promise((r) => setTimeout(r, 300))
  expect(made.source).toBe(code)
  w.applyTyped()
  await param('osc', 'frequency', 330)
  w.code = `${w.code}const pan = new StereoPannerNode(ctx, { pan: 0.5 });\ngain.connect(pan).connect(ctx.destination);\n`
  w.applyTyped()
  await ready()
  await param('pan', 'pan', 0.5)
  expect(w.edited).toBe(false)
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
}, 60_000)

test('typed code that does not parse is not applied, and what plays goes on', async () => {
  const { made, w } = await playing()
  const runs = made.restarts
  w.code = `${code}const more = new GainNode(ctx, {\n`
  w.applyTyped()
  expect(w.refused).toContain('does not parse')
  expect(made.source).toBe(code)
  expect(made.playing).toBe(true)
  expect(made.restarts).toBe(runs)
  w.code = code
  w.applyTyped()
  expect(w.edited).toBe(false)
}, 60_000)

test('typed code that needs a new run gets one, and says why', async () => {
  const { made, w, ready } = await playing()
  const runs = made.restarts
  w.code = code.replace('osc.start();', 'osc.start(0);')
  w.applyTyped()
  await vi.waitFor(() => expect(made.restarts).toBe(runs + 1), 10_000)
  await ready()
  expect(made.restartReason).toContain('osc.start()')
}, 60_000)

test('the graph is not edited while typed code waits', async () => {
  const { made, w, ready, param } = await playing()
  const typed = code.replace('frequency: 220', 'frequency: 330')
  w.code = typed
  const set = { type: 'setParam', node: 'gain', param: 'gain', value: 0.4 } as const
  expect(w.apply(set)).toBe(false)
  expect(w.apply({ type: 'add', nodeType: 'GainNode' })).toBe(false)
  expect(w.code).toBe(typed)
  w.applyTyped()
  await ready()
  expect(w.apply(set)).toBe(true)
  await param('gain', 'gain', 0.4)
  expect(made.errors).toEqual([])
}, 60_000)

test('typed code is applied to the graph while nothing plays too', async () => {
  const { made, w, ready } = await playing()
  made.stop()
  w.code = `${code}const pan = new StereoPannerNode(ctx);\n`
  w.applyTyped()
  await ready()
  expect(w.edited).toBe(false)
  expect(made.playing).toBe(false)
  await vi.waitFor(() => expect(made.graph.nodes.map((n) => n.id)).toContain('pan'), 5000)
}, 60_000)

test('an option that is typed in, or out, is given to the node that plays', async () => {
  const { made, w, ready, param } = await playing()
  const runs = made.restarts
  const type = async (text: string) => {
    w.code = text
    w.applyTyped()
    await ready()
  }
  await type(code.replace('frequency: 220', "frequency: 110 * 3, type: 'square', detune: 5"))
  await param('osc', 'frequency', 330)
  await param('osc', 'detune', 5)
  await vi.waitFor(() => expect(made.live.osc!.settings.type?.value).toBe('square'), 5000)
  // a number typed over afterwards is still heard
  await type(w.code.replace('detune: 5', 'detune: 7'))
  await param('osc', 'detune', 7)
  await type(w.code.replace(', detune: 7', ''))
  await param('osc', 'detune', 0)
  // a property goes to its default with its option
  await type(w.code.replace(", type: 'square'", ''))
  await vi.waitFor(() => expect(made.live.osc!.settings.type?.value).toBe('sine'), 5000)
  expect(made.restarts).toBe(runs)
  expect(made.pending).toBe(false)
  expect(made.graph.nodes.map((n) => n.id)).toContain('osc')
  expect(made.errors).toEqual([])
}, 60_000)

test('an option that the browser rejects shows its error, and a text it does not know runs again', async () => {
  const { made, w, ready } = await playing()
  const runs = made.restarts
  w.code = code.replace('{ gain: 0.2 }', '{ gain: 0.2, channelCount: 99 }')
  w.applyTyped()
  await vi.waitFor(() => expect(made.errors.join()).toContain('99'), 5000)
  expect(made.restarts).toBe(runs)
  await ready()
  w.code = w.code.replace('frequency: 220', "frequency: 220, type: 'sinx'")
  w.applyTyped()
  await vi.waitFor(() => expect(made.restarts).toBe(runs + 1), 10_000)
}, 60_000)

test.each([
  ['only the constructor takes', 'osc', 'frequency: 220', 'frequency: 220, periodicWave: wave'],
  ['a class of the document takes', 'pad', 'new PadNode(ctx)', 'new PadNode(ctx, { gain: 0.5 })'],
])(
  'an option that %s runs the document again',
  async (_, __, was, now) => {
    const text = `${code}const wave = ctx.createPeriodicWave([0, 1], [0, 0]);
class PadNode extends GainNode { constructor(c) { super(c); this.gain.value = 0.3 } }
const pad = new PadNode(ctx);
osc.connect(pad);
`.replace('const osc', 'const early = 0;\nconst osc')
    const made = (session = new Session())
    const w = new Workspace(made, text)
    await fromClick(() => void made.run(text, false, true))
    await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
    const runs = made.restarts
    w.code = text.replace(was, now)
    w.applyTyped()
    await vi.waitFor(() => expect(made.restarts).toBe(runs + 1), 10_000)
  },
  60_000,
)
