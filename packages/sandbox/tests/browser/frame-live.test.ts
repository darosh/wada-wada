// `frame` while it plays: what is measured, changed from the app, played and extended.
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vite-plus/test'
import loudness from 'virtual:wada-loudness'
import transport from 'virtual:wada-lib/transport'
import runtimeSource from 'virtual:wada-lib/runtime'
import { libraryAddresses } from '@wada-wada/runtime/specifiers'
import type { RecordReply } from '../../src/protocol.ts'

/** What the frame is sent of the libraries that code imports. */
const runtime = [
  { specifier: '@wada-wada/transport', source: transport },
  { specifier: '@wada-wada/runtime', aliases: libraryAddresses('runtime'), source: runtimeSource },
]
import { fixture } from '../fixtures.ts'
import { fromClick } from './click.ts'
import { ask, connect, live, reset, run } from './frame-harness.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const sound = (document: string, options: Parameters<typeof run>[1] = {}) =>
  fromClick(() => run(document, { warmup: false, meter: loudness, ...options }))
const keyOf = (state: { report: { nodes: { key: string; type: string }[] } }, type: string) =>
  state.report.nodes.find((n) => n.type === type)!.key

beforeAll(() => connect())
afterEach(async () => {
  await reset()
})
afterAll(async () => {
  await reset()
})

const TONE = `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const amp = new GainNode(ctx, { gain: 0.5 });
const analyser = new AnalyserNode(ctx);
osc.connect(amp);
amp.connect(analyser);
amp.connect(ctx.destination);
osc.start();
`

async function running() {
  const state = await sound(TONE)
  await vi.waitFor(async () => expect((await live()).contexts[0]?.state).toBe('running'))
  return state
}

test('a run that is heard has contexts that run, levels, and a signal on each node', async () => {
  const state = await running()
  expect(state.errors).toEqual([])
  await vi.waitFor(async () => {
    const now = await live()
    expect(now.levels[0]).toBeGreaterThan(0.1)
    const amp = now.nodes[keyOf(state, 'GainNode')]!
    expect(amp.signal!.peak).toBeGreaterThan(0.1)
    expect(amp.params.gain!.value).toBe(0.5)
    expect(now.nodes[keyOf(state, 'AnalyserNode')]!.analysis).toBeDefined()
  })
  const now = await live()
  const out = now.nodes['destination:0']!
  expect(out.output!.sampleRate).toBeGreaterThan(0)
  expect(out.engine!.created).toBeGreaterThanOrEqual(3)
  expect(out.engine!.taps).toBeGreaterThan(0)
  expect(now.nodes[keyOf(state, 'OscillatorNode')]!.settings.type).toBeDefined()
})

test('scopes are opened for a node and for the destination, stereo and loudness too, and closed', async () => {
  const state = await running()
  const key = keyOf(state, 'GainNode')
  await vi.waitFor(async () => {
    const now = await live([
      { key, output: 0 },
      { key: 'destination:0', output: 0, stereo: true, loudness: true },
    ])
    expect(Object.keys(now.scopes).toSorted()).toEqual([`${key}|0`, 'destination:0|0'].toSorted())
    const wave = now.scopes[`${key}|0`]!.wave
    expect(wave.length).toBeGreaterThan(0)
    expect(now.scopes['destination:0|0']!.left).toBeDefined()
  })
  await sleep(300)
  const stereo = await live([{ key, output: 0, stereo: true, loudness: true }])
  expect(stereo.scopes[`${key}|0`]!.right).toBeDefined()
  await sleep(500)
  const again = await live([{ key, output: 0, stereo: true, loudness: true }])
  expect(again.scopes[`${key}|0`]!.loudness).toBeDefined()
  // a scope that is no more asked for is closed, and so are the stereo and loudness taps
  expect(Object.keys((await live()).scopes)).toEqual([])
  // a scope of a node that is not there has nothing yet
  expect(Object.keys((await live([{ key: 'nothing', output: 0 }])).scopes)).toEqual([])
})

test('a param is set with a short ramp, and one that is not there is left', async () => {
  const state = await running()
  const key = keyOf(state, 'GainNode')
  await ask({ type: 'set', key, param: 'gain', value: 0.25 })
  await ask({ type: 'set', key, param: 'gain', value: 9 })
  await ask({ type: 'set', key: 'nothing', param: 'gain', value: 1 })
  await ask({ type: 'set', key, param: 'nope', value: 1 })
  await vi.waitFor(async () =>
    expect((await live()).nodes[key]!.params.gain!.value).toBeCloseTo(9, 1),
  )
})

test('a property is tried and put back, or kept, and a refused value says why', async () => {
  const state = await running()
  const key = keyOf(state, 'OscillatorNode')
  expect(await ask({ type: 'setProp', key, prop: 'type', value: 'square', keep: false })).toBe(
    undefined,
  )
  expect((await live()).nodes[key]!.settings.type).toEqual({ value: 'sine' })
  await ask({ type: 'setProp', key, prop: 'type', value: 'square', keep: true })
  expect((await live()).nodes[key]!.settings.type).toEqual({ value: 'square' })
  expect(
    await ask({ type: 'setProp', key, prop: 'channelCount', value: 0, keep: false }),
  ).toBeTypeOf('string')
  expect(
    await ask({ type: 'setProp', key: 'nothing', prop: 'type', value: 'x', keep: true }),
  ).toMatch(/no node/)
})

test('mute and solo close the connections that they leave out, bypass lets the sound by', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const amp = new GainNode(ctx, { gain: 0.5 });
const other = new GainNode(ctx, { gain: 0.5 });
osc.connect(amp).connect(ctx.destination);
osc.connect(other).connect(ctx.destination);
osc.start();
`)
  const nodes = state.report.nodes.filter((n) => n.type === 'GainNode').map((n) => n.key)
  const peak = async () => {
    await sleep(250)
    return (await live()).levels[0]!
  }
  await vi.waitFor(async () => expect(await peak()).toBeGreaterThan(0.1))
  const loud = await peak()
  await ask({ type: 'mix', mix: { muted: nodes.map((n) => [n]), soloed: [], bypassed: [] } })
  await vi.waitFor(async () => expect(await peak()).toBeLessThan(0.01))
  await ask({ type: 'mix', mix: { muted: [], soloed: [[nodes[0]!]], bypassed: [] } })
  await vi.waitFor(async () => expect(await peak()).toBeGreaterThan(0.1))
  expect(await peak()).toBeLessThan(loud)
  const oscillator = keyOf(state, 'OscillatorNode')
  await ask({ type: 'mix', mix: { muted: [], soloed: [], bypassed: [[nodes[0]!, oscillator]] } })
  await sleep(200)
  await ask({ type: 'mix', mix: { muted: [], soloed: [], bypassed: [[nodes[0]!]] } })
  await sleep(200)
  await ask({ type: 'mix', mix: { muted: [], soloed: [], bypassed: [] } })
  await vi.waitFor(async () => expect(await peak()).toBeGreaterThan(0.1))
})

test('a run that starts muted, with a node that connects later, still honours the mix', async () => {
  const state = await sound(
    `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
const amp = new GainNode(ctx, { gain: 0.5 });
osc.connect(amp);
osc.start();
setTimeout(() => amp.connect(ctx.destination), 100);
`,
    { mix: { muted: [], soloed: [], bypassed: [] } },
  )
  const amp = keyOf(state, 'GainNode')
  await ask({ type: 'mix', mix: { muted: [[amp]], soloed: [], bypassed: [] } })
  await sleep(400)
  expect((await live()).levels[0]).toBeLessThan(0.01)
})

test('numbers that the code reads are changed from the app, those read once are named', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`)
  expect(state.errors).toEqual([])
  expect(await ask({ type: 'numbers', values: [[0, 330]] })).toBeInstanceOf(Array)
})

test('a note of an instrument is played, held and released, and a missing one is an error', async () => {
  const state = await sound(fixture('instrument-held'), { instrumentSites: [] })
  expect(state.errors).toEqual([])
  const voice = await ask<number | undefined>({
    type: 'play',
    name: '_playKey',
    args: ['time', 60, 0.8],
  })
  expect(voice).toBeTypeOf('number')
  await sleep(100)
  await ask({ type: 'release', voice: voice! })
  // a voice that is gone
  await ask({ type: 'release', voice: 999 })
  expect(await ask({ type: 'play', name: 'nothing', args: [], silent: true })).toBeUndefined()
  expect((await live()).errors).toEqual([])
  await ask({ type: 'play', name: 'nothing', args: [] })
  expect((await live()).errors.join()).toMatch(/no instrument named "nothing"/)
})

test('code that is added while it plays runs with the names of the first', async () => {
  await sound(`
const ctx = new AudioContext();
const base = new GainNode(ctx, { gain: 0.1 });
base.connect(ctx.destination);
`)
  const state = await ask<Awaited<ReturnType<typeof run>>>({
    type: 'extend',
    code: `const added = new OscillatorNode(ctx);
added.connect(base);`,
    imports: ['ctx', 'base'],
    names: ['added'],
    instrumentSites: [],
  })
  expect(state.errors).toEqual([])
})

test('the output device is moved, and a name that no device has says so', async () => {
  await running()
  expect(await ask({ type: 'sink', device: '' })).toBeUndefined()
  const devices = navigator.mediaDevices
  const enumerate = vi
    .spyOn(devices, 'enumerateDevices')
    .mockResolvedValue([
      { kind: 'audiooutput', label: 'Speakers', deviceId: 'x' } as MediaDeviceInfo,
    ])
  expect(await ask({ type: 'sink', device: 'Gone' })).toMatch(/no output device is named "Gone"/)
  enumerate.mockRestore()
})

test('a device is moved for the context at one place only, and says so for the others', async () => {
  await sound(`
const one = new AudioContext();
const two = new AudioContext();
new GainNode(one).connect(one.destination);
new GainNode(two).connect(two.destination);
`)
  expect(await ask({ type: 'sink', device: '', index: 1 })).toBeUndefined()
  const enumerate = vi
    .spyOn(navigator.mediaDevices, 'enumerateDevices')
    .mockResolvedValue([
      { kind: 'audiooutput', label: 'Speakers', deviceId: 'x' } as MediaDeviceInfo,
    ])
  // the first context is not asked, so a device that is not there does not stop the second
  expect(await ask({ type: 'sink', device: 'Gone', index: 1 })).toMatch(/no output device is named/)
  expect(await ask({ type: 'sink', device: '', index: 0 })).toBeUndefined()
  enumerate.mockRestore()
  const now = await live()
  expect(now.nodes['destination:0']).toBeDefined()
  expect(now.nodes['destination:1']).toBeDefined()
})

test('a stream out has a level and a scope, though it has no output, and tells what it is', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const out = new MediaStreamAudioDestinationNode(ctx);
osc.connect(out);
osc.start();
`)
  const key = keyOf(state, 'MediaStreamAudioDestinationNode')
  await vi.waitFor(async () => {
    const now = await live([{ key, output: 0 }])
    expect(now.nodes[key]!.signal!.peak).toBeGreaterThan(0.1)
    expect(now.scopes[`${key}|0`]?.wave.some((x) => Math.abs(x) > 0.1)).toBe(true)
  })
  const { streamOut } = (await live()).nodes[key]!
  expect(streamOut).toMatchObject({ channels: 2, tracks: 1, live: true })
  // a helper of the runtime is no node of the graph
  expect(state.report.nodes.map((n) => n.type)).not.toContain('MediaStreamAudioSourceNode')
})

test('a stream out is recorded as PCM, apart from the output, and stopping ends it', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
const out = new MediaStreamAudioDestinationNode(ctx);
osc.connect(out);
osc.start();
`)
  const key = keyOf(state, 'MediaStreamAudioDestinationNode')
  const take = (action: 'start' | 'drain' | 'stop') =>
    ask<RecordReply>({ type: 'streamRecord', key, action })
  expect((await take('start')).error).toBeUndefined()
  expect((await live()).nodes[key]!.streamOut!.recording).toBe(true)
  const heard: Float32Array[] = []
  await vi.waitFor(async () => {
    heard.push(...(await take('drain')).chunks)
    expect(heard.length).toBeGreaterThan(2)
  })
  // the tone is in it
  expect(Math.max(...heard.flatMap((block) => [...block].map(Math.abs)))).toBeGreaterThan(0.1)
  const last = await take('stop')
  expect(last.ended).toBe(false)
  expect((await live()).nodes[key]!.streamOut!.recording).toBe(false)
  // nothing is taking now
  expect((await take('drain')).ended).toBe(true)
  expect(
    (await ask<RecordReply>({ type: 'streamRecord', key: 'none:0', action: 'start' })).error,
  ).toBe('no stream out is there')
})

test('a media element tells how it plays', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const player = new Audio();
player.loop = true;
player.playbackRate = 1.5;
const source = new MediaElementAudioSourceNode(ctx, { mediaElement: player });
source.connect(ctx.destination);
`)
  const { media } = (await live()).nodes[keyOf(state, 'MediaElementAudioSourceNode')]!
  expect(media).toMatchObject({ state: 'paused', loop: true, playbackRate: 1.5, name: '' })
})

test('the element of a media node is set from the app, and the code is left as it is', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const player = new Audio();
const source = new MediaElementAudioSourceNode(ctx, { mediaElement: player });
source.connect(ctx.destination);
`)
  const key = keyOf(state, 'MediaElementAudioSourceNode')
  await ask({ type: 'media', key, name: 'loop', value: true })
  await ask({ type: 'media', key, name: 'playbackRate', value: 2 })
  const { media } = (await live()).nodes[key]!
  expect(media).toMatchObject({ loop: true, playbackRate: 2 })
  // pausing what is not playing leaves it so
  await ask({ type: 'media', key, name: 'state', value: 'paused' })
  expect((await live()).nodes[key]!.media!.state).toBe('paused')
  // a name that is none of its values is nothing, and a node that is no element is left alone
  await ask({ type: 'media', key, name: 'nothing', value: 1 })
  await ask({ type: 'media', key: 'destination:0', name: 'loop', value: true })
})

test('a silent run has contexts with no output', async () => {
  await sound(TONE, { silent: true })
  const now = await live()
  expect(now.errors).toEqual([])
  expect(now.nodes['destination:0']!.output!.silent).toBe(true)
})

test('a run with libraries tweaked and the runtime imported has no error', async () => {
  const state = await sound(
    `import { clip } from '@wada-wada/runtime';
const ctx = new AudioContext();
new OscillatorNode(ctx).connect(ctx.destination);`,
    { libraryTweaks: true, libraries: runtime },
  )
  expect(state.errors).toEqual([])
})

test('a convolver has the channels that reach it counted by a worklet', async () => {
  const state = await sound(`
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
const conv = new ConvolverNode(ctx, { buffer: ctx.createBuffer(2, 1000, ctx.sampleRate) });
osc.connect(conv).connect(ctx.destination);
osc.start();
`)
  expect(state.errors).toEqual([])
  const key = keyOf(state, 'ConvolverNode')
  await vi.waitFor(async () => {
    const now = await live()
    expect(now.nodes[key]!.channels).toMatchObject({ buffer: 2 })
    expect(now.nodes[key]!.channels!.input).toBe(1)
  })
})

test('the clips of a pattern are listed, play notes, and are stopped and started by id', async () => {
  const state = await sound(fixture('seq-three-voices'), {
    libraries: runtime,
    instrumentSites: [],
  })
  expect(state.errors).toEqual([])
  await vi.waitFor(async () => expect((await live()).clips.length).toBeGreaterThan(0))
  const [clip] = (await live()).clips
  await vi.waitFor(async () => expect((await live()).notes.length).toBeGreaterThan(0))
  await ask({ type: 'clip', id: clip!.id, action: 'stop' })
  await ask({ type: 'clip', id: clip!.id, action: 'start' })
  expect((await live()).errors).toEqual([])
})

test('Tone.js gets a plain context, and what it makes is named after its objects', async () => {
  const state = await sound(fixture('lib-tone'), { libraryTweaks: true })
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () => {
      const { report } = await ask<typeof state>({ type: 'report' })
      expect(report.nodes.length).toBeGreaterThan(3)
      expect(report.nodes.some((n) => n.part)).toBe(true)
    },
    { timeout: 20_000 },
  )
  // names that came late, and a context that the code replaced
  await sleep(3200)
  const { report } = await ask<typeof state>({ type: 'report' })
  expect(report.nodes.some((n) => n.part?.root === 'PluckSynth')).toBe(true)
})
