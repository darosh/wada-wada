// The "done when" list of roadmap stage 1.
import type { Graph } from '@wada-wada/graph'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox, type SandboxOptions, type Snapshot } from '../../src/index.ts'

// doc/ is not in git, so a fresh clone has no examples
const files = import.meta.glob<string>('../../../../doc/initial-branstorming/example-*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const examples = Object.fromEntries(
  Object.entries(files).map(([path, code]) => [path.replace(/^.*example-|\.js$/g, ''), code]),
)

let sandbox: Sandbox | undefined
let source = ''

const start = (code: string, options?: SandboxOptions) => {
  sandbox?.dispose()
  source = code
  sandbox = createSandbox(code, options)
  return sandbox.run()
}
const snapshot = () => sandbox!.snapshot()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const total = (graph: Graph, key: 'created' | 'alive') =>
  graph.nodes.reduce((sum, node) => sum + node.instances[key], 0)
const ids = (graph: Graph) => [...graph.nodes, ...graph.edges].map((x) => x.id).toSorted()

function check(state: Snapshot) {
  expect(state.errors).toEqual([])
  expect(state.contexts.map((c) => c.state)).toEqual(['running'])
  return state
}

/** Runs an example from a real click, which is what allows audio to start. */
async function play(example: string, wait = 3000) {
  await fromClick(() => start(examples[example]!))
  await sleep(wait)
  return check(await snapshot())
}

/** Every node and edge points at real text in the document. */
function checkSources({ graph }: Snapshot) {
  for (const node of graph.nodes) {
    expect(node.source, `no source for ${node.id}`).toBeTruthy()
    const text = source.slice(node.source!.start, node.source!.end)
    expect(text, node.id).toMatch(/create|new /)
  }
  for (const edge of graph.edges) {
    expect(edge.sources.length, `no source for ${edge.id}`).toBeGreaterThan(0)
    for (const site of edge.sources)
      expect(source.slice(site.start, site.end), edge.id).toMatch(/\.connect\(/)
  }
}

async function loudest() {
  let peak = 0
  for (let i = 0; i < 30; i++) {
    peak = Math.max(peak, (await snapshot()).levels[0]!)
    await sleep(50)
  }
  return peak
}

afterAll(() => sandbox?.dispose())

describe.skipIf(!Object.keys(examples).length)('examples', () => {
  test('drone: the whole graph, with modulation and a delay loop', async () => {
    const state = await play('drone')
    const { graph } = state
    // 29 nodes and the destination
    expect(graph.nodes).toHaveLength(30)
    expect(graph.edges).toHaveLength(34)
    checkSources(state)
    expect(graph.edges.some((e) => e.kind === 'modulation')).toBe(true)
    const reaches = (from: string, to: string, seen = new Set<string>()): boolean =>
      graph.edges
        .filter((e) => e.from === from && e.kind === 'audio')
        .some((e) => e.to === to || (!seen.has(e.to) && reaches(e.to, to, seen.add(e.to))))
    const looping = graph.nodes.filter((n) => reaches(n.id, n.id))
    expect(looping.map((n) => n.type)).toContain('DelayNode')
    expect(await loudest()).toBeGreaterThan(0.01)
  })

  // templates and their names stay, while instances keep coming; the beat keeps
  // time: 4 hats a second, 2 kicks a second
  test.for([
    { example: 'machine', templates: 9, id: 'playHat/source', key: 'started', rate: 4 },
    { example: 'kick', templates: 12, id: 'createEnvelope/env', key: 'created', rate: 2 },
  ] as const)(
    '$example: stable templates, steady beat',
    async ({ example, templates, id, key, rate }) => {
      const first = await play(example)
      await sleep(8000)
      const later = check(await snapshot())
      expect(first.graph.nodes.filter((n) => n.id !== 'destination')).toHaveLength(templates)
      expect(ids(later.graph)).toEqual(ids(first.graph))
      expect(total(later.graph, 'created')).toBeGreaterThan(total(first.graph, 'created'))
      checkSources(later)
      const count = (s: Snapshot) => s.graph.nodes.find((n) => n.id === id)!.instances[key]
      const measured =
        (count(later) - count(first)) / (later.contexts[0]!.time - first.contexts[0]!.time)
      expect(Math.abs(measured - rate), `${id}: ${measured.toFixed(1)}/s`).toBeLessThan(rate * 0.2)
      expect(await loudest()).toBeGreaterThan(0.01)
      if (example === 'kick') {
        for (const once of ['createEnvelope/env', 'createEnvelope/choke', 'noise'])
          expect(later.graph.nodes.filter((n) => n.id === once)).toHaveLength(1)
      }
    },
  )

  // an automated frequency moves, and a modulator's output swings
  test.for(['kick', 'drone'])('%s: live values change', async (example) => {
    await play(example)
    const seen = new Set<number>()
    for (let i = 0; i < 30; i++) {
      const { nodes } = await sandbox!.live()
      seen.add(
        example === 'kick'
          ? nodes.sineOsc!.params.frequency!.value
          : nodes.vibratoDepth!.signal!.value,
      )
      await sleep(70)
    }
    expect(seen.size).toBeGreaterThan(5)
  })

  // needs network access
  test('tone: a library from cdnjs plays, grouped by its objects', async () => {
    await play('tone', 0) // the notes are over after 3 s
    expect(await loudest()).toBeGreaterThan(0.01)
    await sleep(1000)
    const { graph } = check(await snapshot())
    const node = (id: string) => graph.nodes.find((n) => n.id === id)
    // the worklet loads late, and still belongs to the synth
    expect(node('plucky/lfcf/output/worklet')?.type).toBe('AudioWorkletNode')
    expect(node('plucky/lfcf/input/filter')?.group?.map((g) => g.type)).toEqual([
      'PluckSynth',
      'LowpassCombFilter',
      'OnePoleFilter',
    ])
    // one template for the four notes
    expect(node('plucky/AudioBufferSource')?.instances.created).toBe(4)
  })

  // needs network access
  test('tone: plays without the library tweaks', async () => {
    await start(examples.tone!, { libraryTweaks: false })
    expect(await loudest()).toBeGreaterThan(0.01)
    const { graph, errors } = await snapshot()
    expect(errors).toEqual([])
    expect(graph.nodes.some((n) => n.group)).toBe(false)
  })

  // needs network access
  test('undertone: a library from jsdelivr plays', async () => {
    const state = await play('undertone')
    expect(state.graph.nodes.length).toBeGreaterThan(1)
    expect(await loudest()).toBeGreaterThan(0.01)
  })

  // with forced collections, only a few voices stay alive
  test('machine: finished voices can be freed, even with scopes open', async () => {
    await play('machine')
    await start(`${source}\nsetInterval(() => globalThis.gc(), 500);`)
    await sleep(1500) // until every voice has played once
    await snapshot() // scopes are addressed by node id
    const targets = ['playHat/source', 'playSnare/env', 'playKick/osc']
    const peaks: Record<string, number> = {}
    for (let i = 0; i < 80; i++) {
      const live = await sandbox!.live(targets.map((node) => ({ node, output: 0 })))
      for (const [id, { wave }] of Object.entries(live.scopes))
        peaks[id] = Math.max(peaks[id] ?? 0, ...wave)
      await sleep(100)
    }
    for (const node of targets) expect(peaks[`${node}|0`], node).toBeGreaterThan(0.01)
    const { graph, errors } = await snapshot()
    expect(errors).toEqual([])
    expect(total(graph, 'created')).toBeGreaterThan(80)
    expect(total(graph, 'alive')).toBeLessThan(40)
  })
})

test('an endless loop is given up on, and the next run works', async () => {
  await expect(start('while (true) {}', { timeout: 1000 })).rejects.toThrow(/no answer/)
  await start('new AudioContext()')
})

// needs network access. These were fixed to the first context when the library loaded.
test('Tone.Transport and Tone.Destination work with the replaced context', async () => {
  await fromClick(() =>
    start(`import "https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js";
Tone.Destination.volume.value = -6;
const lead = new Tone.Synth().toDestination();
new Tone.Loop((time) => lead.triggerAttackRelease("C4", "16n", time), "8n").start(0);
Tone.Transport.start();`),
  )
  await sleep(1000)
  expect(await loudest()).toBeGreaterThan(0.01)
  check(await snapshot())
})

// needs network access. Samples may be fetched from freesound's CDN, and nowhere else.
test('a file of freesound can be fetched and played, another host is blocked', async () => {
  await fromClick(() =>
    start(`const ctx = new AudioContext()
const response = await fetch('https://cdn.freesound.org/previews/73/73617_157342-lq.mp3')
const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
source.connect(ctx.destination)
source.start()`),
  )
  await sleep(1000)
  expect(await loudest()).toBeGreaterThan(0.001)
  check(await snapshot())
  const media = await start(`const a = new Audio()
a.crossOrigin = 'anonymous'
a.src = 'https://cdn.freesound.org/previews/681/681946_11173586-lq.mp3'
await new Promise((ok, no) => { a.oncanplay = ok; a.onerror = () => no(new Error('blocked')); a.load() })`)
  expect(media.errors).toEqual([])
  const { errors } = await start(`await fetch('https://example.com/')`)
  expect(errors.length).toBeGreaterThan(0)
})

test('offline rendering is not part of the graph', async () => {
  const { graph, errors } = await start(`
const offline = new OfflineAudioContext(1, 128, 44100);
new OscillatorNode(offline).connect(offline.createGain());
const ctx = new AudioContext();`)
  expect(errors).toEqual([])
  // only the destination of the context that plays
  expect(graph.nodes.map((n) => n.id)).toEqual(['destination'])
})

test('a value scheduled for later is shown before it applies', async () => {
  await start(`
const ctx = new AudioContext();
const filter = ctx.createBiquadFilter();
filter.frequency.setValueAtTime(1600, ctx.currentTime + 60);`)
  expect((await sandbox!.live()).nodes.filter!.params.frequency!.value).toBe(1600)
})

test('errors are reported', async () => {
  const { errors } = await start('\nnope()')
  expect(errors.join()).toMatch(/nope is not defined/)
})

test('a line making several nodes during setup gets a node for each', async () => {
  const { graph, errors } = await start(`
    const ctx = new AudioContext();
    const bus = new GainNode(ctx);
    const bank = [1, 2, 3].map(() => {
      const filter = new BiquadFilterNode(ctx);
      filter.connect(bus);
      return filter;
    });
    const pushed = [];
    for (let i = 0; i < 2; i++) pushed.push(ctx.createDelay());
    for (let i = 0; i < 40; i++) { const many = ctx.createWaveShaper(); }
    const voice = () => { const env = new GainNode(ctx); };
    for (let i = 0; i < 2; i++) voice();
    setTimeout(() => {
      for (let i = 0; i < 3; i++) { const late = new StereoPannerNode(ctx); }
    });
  `)
  await sleep(100)
  expect(errors).toEqual([])
  const later = (await snapshot()).graph
  const of = (type: string) => later.nodes.filter((n) => n.type === type)
  expect(of('BiquadFilterNode').map((n) => n.id)).toEqual(['filter', 'filter#2', 'filter#3'])
  expect(graph.edges.map((e) => e.from)).toEqual(['filter', 'filter#2', 'filter#3'])
  expect(of('DelayNode')).toHaveLength(2)
  expect(of('WaveShaperNode')).toHaveLength(16)
  expect(of('WaveShaperNode').at(-1)!.instances.created).toBe(25)
  expect(of('GainNode').map((n) => [n.id, n.instances.created])).toEqual([
    ['bus', 1],
    ['voice/env', 2],
  ])
  expect(of('StereoPannerNode').map((n) => n.instances.created)).toEqual([3])
})

test('a function called from two places in setup makes a node for each', async () => {
  const { graph, errors } = await start(`
    const ctx = new AudioContext();
    const lfo = (rate) => { const osc = new OscillatorNode(ctx, { frequency: rate }); return osc; };
    const chorus = () => { const mod = lfo(1); const wet = new GainNode(ctx); mod.connect(wet); return wet; };
    const tremolo = () => { const mod = lfo(5); const amp = new GainNode(ctx); mod.connect(amp.gain); return amp; };
    chorus().connect(ctx.destination);
    tremolo().connect(ctx.destination);
  `)
  expect(errors).toEqual([])
  const oscs = graph.nodes.filter((n) => n.type === 'OscillatorNode')
  expect(oscs.map((n) => n.id).toSorted()).toEqual(['chorus/lfo/osc', 'tremolo/lfo/osc'])
  expect(oscs.every((n) => n.instances.created === 1)).toBe(true)
})

test('a function called in setup and again by a timer is one node, as the voices of one thing', async () => {
  const { errors } = await start(`
    const ctx = new AudioContext();
    const hit = () => { const env = new GainNode(ctx); return env; };
    hit();
    const again = () => { hit(); setTimeout(again, 30); };
    again();
  `)
  await sleep(200)
  expect(errors).toEqual([])
  const envs = (await snapshot()).graph.nodes.filter((n) => n.type === 'GainNode')
  expect(envs.map((n) => n.id)).toEqual(['hit/env'])
  expect(envs[0]!.instances.created).toBeGreaterThan(3)
})
