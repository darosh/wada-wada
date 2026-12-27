// Mute and solo, listened to at the destination.
import { mixGroups } from '@wada-wada/graph'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox, type SandboxOptions } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

async function start(code: string, options?: SandboxOptions) {
  const made = await fromClick(() => (sandbox = createSandbox(code, options)).run())
  expect(made.errors).toEqual([])
  return made
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The peak at the destination, once what was asked for has been ramped to. */
async function heard() {
  await sleep(250)
  const { nodes, errors } = await sandbox!.live()
  expect(errors).toEqual([])
  return nodes.destination!.signal!.peak
}

/** Waits for the destination to be at `peak`: the meter of a busy machine comes late. */
const heardAs = (peak: number) =>
  vi.waitFor(async () => {
    const { nodes, errors } = await sandbox!.live()
    expect(errors).toEqual([])
    expect(nodes.destination!.signal!.peak).toBeCloseTo(peak, 2)
  })

/** Sends what is muted and soloed, by node id, as the app does. */
async function mix(muted: string[], soloed: string[] = [], bypassed: string[] = []) {
  const { graph } = await sandbox!.snapshot()
  await sandbox!.setMix(
    mixGroups(graph, new Set(muted), new Set(soloed), (n) => n.key, new Set(bypassed)),
  )
}

// two sources of different levels, so that what is heard tells which
const TWO = `
const ctx = new AudioContext();
const loud = new ConstantSourceNode(ctx, { offset: 0.5 });
const soft = new ConstantSourceNode(ctx, { offset: 0.125 });
loud.connect(ctx.destination);
soft.connect(ctx.destination);
loud.start();
soft.start();
`

test('mute closes a node and opens it again', async () => {
  await start(TWO)
  await heardAs(0.625)
  await mix(['loud'])
  await heardAs(0.125)
  await mix([])
  await heardAs(0.625)
})

test('solo leaves no dry cable beside what is soloed', async () => {
  await start(`
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const wet = new GainNode(ctx, { gain: 0.25 });
source.connect(ctx.destination);
source.connect(wet).connect(ctx.destination);
source.start();
`)
  await mix([], ['wet'])
  await heardAs(0.125)
})

test('a run is muted from its first sound', async () => {
  const before = await start(TWO)
  const muted = mixGroups(before.graph, new Set(['loud']), new Set(), (n) => n.key)
  sandbox!.dispose()
  await start(TWO, { mix: muted })
  await heardAs(0.125)
})

test('a muted destination is silent', async () => {
  await start(TWO)
  await mix(['destination'])
  expect(await heard()).toBe(0)
})

test('what is muted after a warm-up is muted in the first run', async () => {
  sandbox = createSandbox(TWO, { warmup: true })
  const { graph } = await sandbox.warm()
  const muted = mixGroups(graph, new Set(['loud']), new Set(), (n) => n.key)
  sandbox.dispose()
  await start(TWO, { mix: muted })
  await heardAs(0.125)
})

test('voices made later are muted too', async () => {
  const code = `
const ctx = new AudioContext();
const bus = new GainNode(ctx);
bus.connect(ctx.destination);
setInterval(() => {
  const voice = new ConstantSourceNode(ctx, { offset: 0.5 });
  voice.connect(bus);
  voice.start();
  voice.stop(ctx.currentTime + 0.09);
}, 100);
`
  await start(code)
  await sleep(400)
  await mix(['voice'])
  // the meter looks back a little, and a busy machine is late with the mute: until it is quiet
  await vi.waitFor(async () => expect(await heard()).toBe(0), 20_000)
  // and several looks after, so that no gap between voices counts
  for (let i = 0; i < 3; i++) expect(await heard()).toBe(0)
})

test('a modulation is muted with its node', async () => {
  await start(`
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const amp = new GainNode(ctx, { gain: 0.25 });
const more = new ConstantSourceNode(ctx, { offset: 0.5 });
source.connect(amp).connect(ctx.destination);
more.connect(amp.gain);
source.start();
more.start();
`)
  await heardAs(0.375)
  await mix(['more'])
  await heardAs(0.125)
})

test('disconnect still works, in all its forms', async () => {
  await start(`
const ctx = new AudioContext();
const sources = [0.5, 0.25, 0.125, 0.0625].map((offset) => {
  const source = new ConstantSourceNode(ctx, { offset });
  source.start();
  source.connect(ctx.destination);
  source.connect(ctx.destination);
  return source;
});
sources[0].disconnect();
sources[1].disconnect(0);
sources[2].disconnect(ctx.destination);
let refused = false;
try {
  sources[2].disconnect(ctx.destination);
} catch {
  refused = true;
}
if (!refused) throw new Error("disconnected twice");
`)
  await heardAs(0.0625)
})

test('a connection that the browser refuses leaves nothing behind', async () => {
  const { graph } = await start(`
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
source.start();
let refused = 0;
try {
  source.connect(ctx.destination, 1);
} catch {
  refused++;
}
try {
  source.connect(ctx.destination, 0, 4);
} catch {
  refused++;
}
if (refused !== 2) throw new Error("taken: " + refused);
`)
  expect(graph.edges).toEqual([])
  expect(await heard()).toBe(0)
})

// its output is that of a node inside it, to which it forwards `connect`
const COMPOSITE = `
class Half extends GainNode {
  #output;
  constructor(context) {
    super(context);
    const output = new GainNode(context, { gain: 0.5 });
    super.connect(output);
    this.#output = output;
  }
  connect(...args) {
    this.#output.connect(...args);
    return args[0];
  }
}
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const other = new ConstantSourceNode(ctx, { offset: 0.125 });
const half = new Half(ctx);
source.connect(half);
half.connect(ctx.destination);
other.connect(ctx.destination);
source.start();
other.start();
`

test('a composite is muted and soloed with its parts', async () => {
  await start(COMPOSITE)
  await heardAs(0.375)
  await mix(['half'])
  await heardAs(0.125)
  await mix([], ['half'])
  await heardAs(0.25)
})

test('bypass lets sound past a node without a node of its own', async () => {
  await start(`
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const half = new GainNode(ctx, { gain: 0.5 });
const quarter = new GainNode(ctx, { gain: 0.5 });
source.connect(half).connect(quarter).connect(ctx.destination);
source.start();
`)
  await heardAs(0.125)
  await mix([], [], ['half'])
  await heardAs(0.25)
  await mix([], [], ['half', 'quarter'])
  await heardAs(0.5)
  await mix([], [], [])
  await heardAs(0.125)
})

test('a muted node stays silent when it is bypassed too', async () => {
  await start(`
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const half = new GainNode(ctx, { gain: 0.5 });
source.connect(half).connect(ctx.destination);
source.start();
`)
  await mix(['half'], [], ['half'])
  await heardAs(0)
})

test('bypass of a composite lets the sound past all of its parts', async () => {
  await start(`
const ctx = new AudioContext();
class Damper extends GainNode {
  #out
  constructor(context) {
    super(context, { gain: 0.5 })
    this.#out = new GainNode(context, { gain: 0.5 })
    super.connect(this.#out)
  }
  connect(...args) { this.#out.connect(...args); return args[0] }
}
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
const damper = new Damper(ctx);
source.connect(damper).connect(ctx.destination);
source.start();
`)
  const { graph } = await sandbox!.snapshot()
  const type = graph.nodes.find((n) => n.type === 'Damper')!
  expect(type.members?.length).toBe(1)
  await heardAs(0.125)
  await mix([], [], ['damper'])
  await heardAs(0.5)
  await mix([], [], [])
  await heardAs(0.125)
})
