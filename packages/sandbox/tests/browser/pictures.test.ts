// What views draw besides values: of the output, of analysers, waves and buffers.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createSandbox, type Sandbox } from '../../src/index.ts'
import { fixture } from '../fixtures.ts'
import { fromClick } from './click.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const peak = (x?: Float32Array) => Math.max(...(x ?? [0]).map(Math.abs))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function play(code: string) {
  await fromClick(() => (sandbox = createSandbox(code)).run())
  await sleep(500)
  return (await sandbox!.live()).nodes
}

test('the output says what it runs at', async () => {
  const nodes = await play(`const ctx = new AudioContext();
new OscillatorNode(ctx).connect(ctx.destination);`)
  const output = nodes.destination!.output!
  expect(output.sampleRate).toBeGreaterThan(8000)
  expect(output.baseLatency).toBeGreaterThan(0)
  expect(output.channels).toBe(2)
  expect(output.maxChannels).toBeGreaterThanOrEqual(2)
})

test('an analyser gives what it hears, as it is set', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 1000 });
const scope = new AnalyserNode(ctx, { fftSize: 512 });
osc.connect(scope);
osc.start();`)
  const { wave, spectrum } = nodes.scope!.analysis!
  expect(wave).toHaveLength(128)
  expect(Math.max(...wave)).toBeGreaterThan(0.9)
  expect(spectrum).toHaveLength(64)
  expect(Math.max(...spectrum)).toBeGreaterThan(0.5)
  expect(Math.max(...spectrum)).toBeLessThanOrEqual(1)
  // 1000 Hz is a little over half way from 20 Hz to the top, logarithmic
  const loudest = spectrum.indexOf(Math.max(...spectrum))
  expect(loudest).toBeGreaterThan(24)
  expect(loudest).toBeLessThan(48)
  expect(nodes.scope!.settings.fftSize).toEqual({ value: 512 })
})

test.for([
  ['createPeriodicWave', 'osc.setPeriodicWave(ctx.createPeriodicWave([0, 0], [0, 1]));'],
  ['new PeriodicWave', 'osc.setPeriodicWave(new PeriodicWave(ctx, { imag: [0, 1] }));'],
])('one cycle of a custom wave from %s', async ([, set]) => {
  const nodes = await play(`const ctx = new AudioContext();
const osc = ctx.createOscillator();
${set}`)
  const cycle = nodes.osc!.cycle!
  expect(cycle).toHaveLength(128)
  // a sine
  expect(cycle[0]).toBeCloseTo(0)
  expect(cycle[32]).toBeCloseTo(1)
  expect(cycle[96]).toBeCloseTo(-1)
})

test('a wave given to the constructor of an oscillator', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const wave = new PeriodicWave(ctx, { real: [0, 1] });
const osc = new OscillatorNode(ctx, { type: 'custom', periodicWave: wave });`)
  expect(nodes.osc!.cycle![0]).toBeCloseTo(1)
})

test('the peaks of the buffer of a source', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const buffer = ctx.createBuffer(1, 6400, ctx.sampleRate);
const data = buffer.getChannelData(0);
for (let i = 0; i < 3200; i++) data[i] = i % 2 ? 0.5 : -0.5;
const source = new AudioBufferSourceNode(ctx, { buffer });
const empty = new AudioBufferSourceNode(ctx);`)
  const peaks = nodes.source!.peaks!
  expect(peaks.length).toBeGreaterThan(1)
  expect(peaks[0]).toBeCloseTo(0.5)
  expect(peaks.at(-1)).toBe(0)
  expect(nodes.empty!.peaks).toBeUndefined()
})

test('the channels of a convolver: its response, and what reaches it', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const quad = new ConvolverNode(ctx, { buffer: ctx.createBuffer(4, 128, ctx.sampleRate) });
const mono = new OscillatorNode(ctx);
mono.connect(quad);
const stereo = new ConvolverNode(ctx, { buffer: ctx.createBuffer(2, 128, ctx.sampleRate) });
new AudioBufferSourceNode(ctx, { buffer: ctx.createBuffer(2, 128, ctx.sampleRate) }).connect(stereo);
const bare = new ConvolverNode(ctx);`)
  expect(nodes.quad!.channels).toEqual({ input: 1, buffer: 4 })
  expect(nodes.stereo!.channels).toEqual({ input: 2, buffer: 2 })
  expect(nodes.bare!.channels).toEqual({ input: 1, buffer: 0 })
  expect(nodes.mono!.channels).toBeUndefined()
})

test('the coefficients of an IIR filter, from its constructor or its factory', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const made = new IIRFilterNode(ctx, { feedforward: [0.5, 0.5], feedback: [1] });
const factory = ctx.createIIRFilter([1], [1, -0.5]);`)
  const rate = (await sandbox!.live()).nodes.made!.coefficients!.sampleRate
  expect(nodes.made!.coefficients).toEqual({
    feedforward: [0.5, 0.5],
    feedback: [1],
    sampleRate: rate,
  })
  expect(nodes.factory!.coefficients).toEqual({
    feedforward: [1],
    feedback: [1, -0.5],
    sampleRate: rate,
  })
})

test('the channels that reach a convolver follow a source that is swapped', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const room = new ConvolverNode(ctx, { buffer: ctx.createBuffer(1, 128, ctx.sampleRate) });
const mono = new OscillatorNode(ctx);
const stereo = new AudioBufferSourceNode(ctx, { buffer: ctx.createBuffer(2, 128, ctx.sampleRate) });
mono.connect(room);
setTimeout(() => { mono.disconnect(room); stereo.connect(room); }, 600);`)
  expect(nodes.room!.channels).toEqual({ input: 1, buffer: 1 })
  await sleep(1000)
  expect((await sandbox!.live()).nodes.room!.channels).toEqual({ input: 2, buffer: 1 })
})

test('the sheet of signs runs, with a convolver for each case of the spec', async () => {
  const nodes = await play(fixture('icons'))
  expect((await sandbox!.snapshot()).errors).toEqual([])
  const cases = [
    'monoMono',
    'monoStereo',
    'stereoMono',
    'stereoStereo',
    'stereoMatrix',
    'monoMatrix',
    'noResponse',
  ]
  expect(cases.map((name) => nodes[name]!.channels)).toEqual([
    { input: 1, buffer: 1 },
    { input: 1, buffer: 2 },
    { input: 2, buffer: 1 },
    { input: 2, buffer: 2 },
    { input: 2, buffer: 4 },
    { input: 1, buffer: 4 },
    { input: 1, buffer: 0 },
  ])
})

// reading a spectrum moves on its smoothing, which the code would notice
test('the analyser of the code is not read, only listened beside', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
const scope = ctx.createAnalyser();
scope.getByteFrequencyData = scope.getFloatTimeDomainData = () => { throw new Error('read') };
osc.connect(scope);
osc.start();
scope.disconnect();`)
  expect(Math.max(...nodes.scope!.analysis!.wave)).toBeGreaterThan(0.9)
  expect((await sandbox!.snapshot()).errors).toEqual([])
})

test('an analyser of which there are several is not listened to', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const make = () => ctx.createAnalyser();
for (let i = 0; i < 2; i++) make();`)
  const found = Object.values(nodes).filter((n) => n.settings.fftSize)
  expect(found).toHaveLength(1)
  expect(found[0]!.analysis).toBeUndefined()
})

test('left and right of a scope are apart only when asked for', async () => {
  await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(new StereoPannerNode(ctx, { pan: -1 })).connect(ctx.destination);
osc.start();`)
  const target = { node: 'destination', output: 0 }
  await sandbox!.live([{ ...target, stereo: true }]) // the channels are tapped from here on
  // until the tapped channels have the sound, which a busy machine takes a while to give
  await vi.waitFor(async () => {
    const both = (await sandbox!.live([{ ...target, stereo: true }])).scopes['destination|0']!
    expect(both.left).toHaveLength(512)
    expect(peak(both.left)).toBeGreaterThan(0.5)
    expect(peak(both.right)).toBeLessThan(0.01)
  })
  const mono = (await sandbox!.live([target])).scopes['destination|0']!
  expect(mono.left).toBeUndefined()
  expect(peak(mono.wave)).toBeGreaterThan(0.1)
})

test('a mono signal is the same on both sides', async () => {
  await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(ctx.destination);
osc.start();`)
  const target = { node: 'destination', output: 0, stereo: true }
  await sandbox!.live([target])
  await sleep(300)
  const { left, right } = (await sandbox!.live([target])).scopes['destination|0']!
  expect(Math.max(...left!)).toBeGreaterThan(0.5)
  expect(Math.max(...right!)).toBeGreaterThan(0.5)
})

test('the loudness of a tap, while asked for', async () => {
  await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 997 });
osc.connect(ctx.destination);
osc.start();
setTimeout(() => osc.stop(), 4000);`)
  const target = { node: 'destination', output: 0, loudness: true }
  const read = async () => (await sandbox!.live([target])).scopes['destination|0']!.loudness
  await read() // measured from here on
  // full scale mono from both speakers is 0 LUFS by BS.1770, its peak 0 dBTP; the tone
  // comes when the machine starts it, and the read after it has it all
  const loud = await vi.waitFor(async () => {
    const heard = (await read())!
    expect(Math.abs(heard.momentary)).toBeLessThan(0.5)
    return heard
  }, 20_000)
  // on a busy machine the peaks of a run were seen up to a dB over full scale, which the
  // momentary loudness does not show: they are held from the start of the run
  expect(Math.abs(loud.truePeak)).toBeLessThan(1.5)
  expect(Math.abs(loud.peak)).toBeLessThan(1.5)
  // and it goes on measuring when nothing plays any more
  // the peak is kept until looked at, so a read may still have the loud time in it: each read
  // starts a new one, and the sound stops when the machine gets to it
  const after = await vi.waitFor(async () => {
    const quiet = (await read())!
    expect(quiet.momentary).toBeLessThan(-60)
    expect(quiet.peak).toBeLessThan(-60)
    return quiet
  }, 20_000)
  // the true peak is held from the start of the run, so it never falls, and a busy
  // machine may have added a glitch above the first read, up to the bound of the loud time
  expect(after.truePeak).toBeGreaterThanOrEqual(loud.truePeak - 0.01)
  expect(Math.abs(after.truePeak)).toBeLessThan(1.5)
  // dropped when not asked for, and measured anew
  await sandbox!.live([{ node: 'destination', output: 0 }])
  expect(await read()).toBeUndefined()
})

test("the destination tells how many nodes the code made and how many are the app's", async () => {
  await play(`const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(new GainNode(ctx)).connect(ctx.destination);
osc.start();`)
  const before = (await sandbox!.live()).nodes['destination']!.engine!
  expect(before).toMatchObject({ created: 2, held: 2, connections: 2, gates: 2 })
  expect(before.lag).toBeGreaterThanOrEqual(0)
  // a scope with its loudness and sides adds nodes of the app
  const target = { node: 'destination', output: 0, stereo: true, loudness: true }
  await sandbox!.live([target])
  await sleep(300)
  const after = (await sandbox!.live([target])).nodes['destination']!.engine!
  expect(after.taps).toBeGreaterThan(before.taps)
  expect(after.created).toBe(2)
})

test('a param that is only driven by a connection shows what it is driven to', async () => {
  const nodes = await play(`const ctx = new AudioContext();
const width = new ConstantSourceNode(ctx, { offset: 1 });
width.start();
const pan = new StereoPannerNode(ctx);
width.connect(new GainNode(ctx, { gain: 0.5 })).connect(pan.pan);
const osc = new OscillatorNode(ctx);
osc.connect(pan).connect(ctx.destination);
osc.start();`)
  const pan = Object.values(nodes).find((n) => 'pan' in n.params)!
  expect(pan.params.pan!.value).toBeCloseTo(0.5, 2)
  // an analyser of the app behind the gate counts with the others
  expect(nodes['destination']!.engine!.taps).toBeGreaterThanOrEqual(1)
})
