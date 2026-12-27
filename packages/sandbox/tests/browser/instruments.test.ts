// Playing instruments declared with `@instrument`, see doc/concept/instruments.md.
import type { Graph } from '@wada-wada/graph'
import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { fixture } from '../fixtures.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

const examples = {
  hit: fixture('instrument-oneshot'),
  keys: fixture('instrument-held'),
  tone: fixture('lib-tone-instruments'),
}

let sandbox: Sandbox | undefined
afterEach(() => {
  sandbox?.dispose()
  // the next test must not find this one's, which is gone
  sandbox = undefined
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const created = (graph: Graph) => graph.nodes.reduce((sum, n) => sum + n.instances.created, 0)

/** Runs code from a real click, which is what allows audio to start. */
async function start(code: string) {
  return fromClick(() => (sandbox = createSandbox(code)).run())
}

test('roles turn a MIDI note into what the function takes, and a voice is released', async () => {
  await start(`
const ctx = new AudioContext();
/**
 * @instrument
 * @param {number} when  @time
 * @param {number} f  @hz
 * @param {number} gain  @velocity
 * @returns {{ release(time: number): void }}
 */
const hold = (when, f, gain) => {
  const osc = new OscillatorNode(ctx, { frequency: f });
  const amp = new GainNode(ctx, { gain });
  osc.connect(amp).connect(ctx.destination);
  osc.start(when);
  return { release: (t) => osc.stop(t) };
};
`)
  expect(sandbox!.instruments.map((i) => [i.name, i.gate, i.pitch])).toEqual([['hold', true, 'hz']])
  const voice = await sandbox!.play('hold', { note: 81, velocity: 0.25 })
  expect(voice).toBeTypeOf('number')
  const { graph, errors } = await sandbox!.snapshot()
  expect(errors).toEqual([])
  const live = await sandbox!.live()
  expect(live.nodes['hold/osc']!.params.frequency!.value).toBeCloseTo(880)
  expect(live.nodes['hold/amp']!.params.gain!.value).toBeCloseTo(0.25)
  expect(graph.nodes.find((n) => n.id === 'hold/osc')!.instances.created).toBe(1)

  await sandbox!.release(voice!)
  await sleep(300)
  expect((await sandbox!.live()).nodes['hold/osc']!.ended).toBe(1)
  // a second release, or an unknown voice, is nothing
  await sandbox!.release(voice!)
  expect((await sandbox!.snapshot()).errors).toEqual([])
})

test('a one-shot gives no voice, and an unknown name is refused', async () => {
  await start(`
const ctx = new AudioContext();
/** @instrument */
const blip = (time) => {
  const osc = new OscillatorNode(ctx);
  osc.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.05);
};
`)
  expect(await sandbox!.play('blip')).toBeUndefined()
  expect(await sandbox!.play('blip')).toBeUndefined()
  const { graph } = await sandbox!.snapshot()
  expect(graph.nodes.find((n) => n.id === 'blip/osc')!.instances.created).toBe(2)
  await expect(sandbox!.play('nothing')).rejects.toThrow('no instrument')
})

test('an error in an instrument is reported and does not stop the sandbox', async () => {
  await start(
    "const ctx = new AudioContext();\n/** @instrument */\nconst bad = (time) => { throw new Error('boom') };\n",
  )
  expect(await sandbox!.play('bad')).toBeUndefined()
  expect((await sandbox!.snapshot()).errors.join()).toContain('boom')
})

describe('play examples', () => {
  test('hit: one-shot, each hit makes a voice of the same nodes', async () => {
    const { errors, graph } = await start(examples.hit!)
    expect(errors).toEqual([])
    expect(sandbox!.instruments.map((i) => [i.name, i.gate, i.pitch])).toEqual([
      ['_playHit', false, undefined],
    ])
    const before = created(graph)
    for (let i = 0; i < 3; i++) {
      expect(await sandbox!.play('_playHit')).toBeUndefined()
      await sleep(100)
    }
    const after = await sandbox!.snapshot()
    expect(after.errors).toEqual([])
    // an oscillator, an envelope and its choke for each hit, and always the same three nodes
    expect(created(after.graph)).toBe(before + 9)
    expect(after.graph.nodes.length).toBe(graph.nodes.length + 3)
  })

  test('keys: a held note rings until it is released', async () => {
    await start(examples.keys!)
    const voice = await sandbox!.play('_playKey', { note: 60 })
    expect(voice).toBeTypeOf('number')
    await sandbox!.snapshot() // live values are keyed by the graph of the last one
    await vi.waitFor(async () => {
      const live = await sandbox!.live()
      expect(live.nodes['_playKey/string1']!.params.frequency!.value).toBeCloseTo(261.63, 1)
    })
    await sandbox!.release(voice!)
    // the release rings out, as long as the machine takes to get there
    await vi.waitFor(async () => {
      await sandbox!.snapshot()
      expect((await sandbox!.live()).nodes['_playKey/string1']!.ended).toBe(1)
    })
    expect((await sandbox!.snapshot()).errors).toEqual([])
  })

  test('tone: a synth and an envelope, played and released', async () => {
    const { errors } = await start(examples.tone!)
    expect(errors).toEqual([])
    expect(sandbox!.instruments.map((i) => [i.name, i.gate, i.pitch])).toEqual([
      ['playSynth', true, 'hz'],
      ['playGate', true, undefined],
    ])
    const synth = await sandbox!.play('playSynth', { note: 69 })
    const gate = await sandbox!.play('playGate')
    expect([synth, gate].every((v) => typeof v === 'number')).toBe(true)
    await sleep(400)
    await sandbox!.release(synth!)
    await sandbox!.release(gate!)
    await sleep(300)
    const { errors: after } = await sandbox!.snapshot()
    expect(after).toEqual([])
  })
})

test('a note played while the file still loads is a voice like the others', async () => {
  const run = fromClick(() => {
    sandbox = createSandbox(`
const ctx = new AudioContext();
const envelope = (source) => { const env = new GainNode(ctx); source.connect(env); return env; };
/** @instrument */
const blip = (time) => {
  const osc = new OscillatorNode(ctx);
  envelope(osc);
  osc.start(time);
  osc.stop(time + 0.05);
};
// seen from outside once it is made: the declaration above has run, and the file loads on
const ready = new ConstantSourceNode(ctx);
await new Promise((resolve) => setTimeout(resolve, 600));
`)
    return sandbox.run()
  })
  // the click comes when the browser gets to it, and the sandbox is made by the click
  await vi.waitFor(() => expect(sandbox).toBeDefined())
  // the graph of the text is there from the start, a node that was made is not
  await vi.waitFor(async () => {
    const { graph } = await sandbox!.snapshot()
    expect(graph.nodes.find((n) => n.id === 'ready')?.instances.created).toBe(1)
  })
  await sandbox!.play('blip')
  await run
  await sandbox!.play('blip')
  const { graph, errors } = await sandbox!.snapshot()
  const envs = graph.nodes.filter((n) => n.type === 'GainNode')
  expect([errors, envs.map((n) => [n.id, n.instances.created])]).toEqual([
    [],
    [['envelope/env', 2]],
  ])
})
