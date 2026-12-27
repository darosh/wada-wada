// Patterns that play instruments, see doc/concept/patterns.md.
import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { fixture } from '../fixtures.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

const examples = {
  drums: fixture('seq-three-voices'),
  piano: fixture('seq-two-patterns'),
  tone: fixture('lib-tone-instruments'),
}

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Runs code from a real click, which is what allows audio to start. */
async function start(code: string) {
  return fromClick(() => (sandbox = createSandbox(code)).run())
}

const created = async () => {
  const { graph } = await sandbox!.snapshot()
  return Object.fromEntries(graph.nodes.map((n) => [n.id, n.instances.created]))
}

test('a pattern of instruments plays them on the audio clock, and its nodes stay templates', async () => {
  const { errors } = await start(`
import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx, { cps: 4 });
/** @instrument */
const beep = (time) => {
  const osc = new OscillatorNode(ctx);
  osc.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.05);
};
/** @instrument */
const boop = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 220 });
  osc.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.05);
};
play("beep boop beep beep", { beep, boop }, { clock });
`)
  expect(errors).toEqual([])
  await sleep(1500)
  const { graph, errors: after } = await sandbox!.snapshot()
  expect(after).toEqual([])
  const ids = graph.nodes.map((n) => n.id)
  expect(ids).toEqual(expect.arrayContaining(['beep/osc', 'boop/osc']))
  expect(ids.filter((id) => id.includes('osc'))).toHaveLength(2)
  const count = Object.fromEntries(graph.nodes.map((n) => [n.id, n.instances.created]))
  // four events a second: three beeps for each boop
  expect(count['beep/osc']! / count['boop/osc']!).toBeGreaterThan(1.7)
  expect(count['boop/osc']).toBeGreaterThanOrEqual(3)
  const { clips } = await sandbox!.live()
  expect(clips).toEqual([
    { id: 1, name: 'beep boop beep beep', state: 'playing', cycle: expect.any(Number) },
  ])
})

test('a clip that does not start by itself is launched on the next cycle, and stopped', async () => {
  await start(`
import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx, { cps: 2 });
/** @instrument */
const hit = (time) => {
  const osc = new OscillatorNode(ctx);
  osc.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.05);
};
play("hit", { hit }, { clock, name: "a" });
play("hit*4", { hit }, { clock, name: "b", autostart: false });
`)
  await sleep(300)
  let { clips } = await sandbox!.live()
  expect(clips.map((c) => [c.name, c.state])).toEqual([
    ['a', 'playing'],
    ['b', 'stopped'],
  ])
  await sandbox!.clip(2, 'start')
  expect((await sandbox!.live()).clips[1]!.state).toBe('queued')
  await sleep(1200)
  expect((await sandbox!.live()).clips[1]!.state).toBe('playing')
  await sandbox!.clip(2, 'stop')
  await sleep(1200)
  ;({ clips } = await sandbox!.live())
  expect(clips[1]!.state).toBe('stopped')
  expect(clips[0]!.state).toBe('playing')
  expect((await sandbox!.snapshot()).errors).toEqual([])
})

describe('seq examples', () => {
  test('drums: three voices from one pattern', async () => {
    const { errors } = await start(examples.drums!)
    expect(errors).toEqual([])
    await sleep(3200) // a bar is 2.5 s
    const nodes = await created()
    expect((await sandbox!.snapshot()).errors).toEqual([])
    // kick 4, snare 2, hats 9 in a bar: one envelope for each
    expect(nodes['playKick/osc']).toBeGreaterThanOrEqual(4)
    expect(nodes['playSnare/source']).toBeGreaterThanOrEqual(2)
    expect(nodes['playHat/source']).toBeGreaterThanOrEqual(9)
    expect((await sandbox!.live()).clips.map((c) => c.state)).toEqual(['playing'])
  })

  test('piano: the left hand is launched into the bar of the right', async () => {
    const { errors } = await start(examples.piano!)
    expect(errors).toEqual([])
    expect(sandbox!.instruments.map((i) => i.name)).toEqual(['playKey'])
    const states = async () => (await sandbox!.live()).clips.map((c) => [c.name, c.state])
    await vi.waitFor(async () =>
      expect(await states()).toEqual([
        ['right hand', 'playing'],
        ['left hand', 'stopped'],
      ]),
    )
    await sandbox!.clip(2, 'start')
    // launched into the bar of the right hand: a cycle is 3.2 s, and a busy machine is late
    await vi.waitFor(
      async () => expect((await states()).map((s) => s[1])).toEqual(['playing', 'playing']),
      { timeout: 20_000 },
    )
    const { errors: after } = await sandbox!.snapshot()
    expect(after).toEqual([])
    await vi.waitFor(async () => expect((await created())['playKey/string1']).toBeGreaterThan(15))
  })

  test('tone: a synth and a gate on one clock', async () => {
    await start(examples.tone!)
    await sleep(2500)
    await sandbox!.clip(2, 'start')
    await sleep(4500)
    const { errors } = await sandbox!.snapshot()
    expect(errors).toEqual([])
    expect((await sandbox!.live()).clips.map((c) => c.state)).toEqual(['playing', 'playing'])
  })
})

test('instruments and sequences are nodes of the graph, also after an update', async () => {
  const code = `
import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx, { cps: 4 });
/** @instrument */
const beep = (time) => {};
play("beep", { beep }, { clock, autostart: false });
`
  const { graph } = await start(code)
  expect(graph.nodes.filter((n) => n.event).map((n) => n.id)).toEqual([
    'instrument:beep',
    'clip:#1',
  ])
  expect(graph.edges.filter((e) => e.kind === 'event').map((e) => e.id)).toEqual([
    'clip:#1>instrument:beep',
  ])

  // a keyboard is only in the metadata block: the run goes on, and the graph has it
  const keyboard = `${code}/* @wada\n{\n  "keyboards": { "keys": { "instrument": "beep" } }\n}\n*/\n`
  const updated = sandbox!.update(keyboard)
  expect(updated?.graph.nodes.map((n) => n.id)).toContain('keyboard:keys')
  expect(updated?.graph.edges.map((e) => e.id)).toContain('keyboard:keys>instrument:beep')
})

test('live() hands over the notes that clips make, a moment before they play, on the clock of the system', async () => {
  await start(`
import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx, { cps: 4 });
/** @instrument */
const beep = (time) => {};
/** @instrument */
const boop = (time) => {};
play("beep boop", { beep, boop }, { clock });
`)
  await sleep(1200)
  const { notes, clips } = await sandbox!.live()
  expect(notes.length).toBeGreaterThanOrEqual(4)
  // the first word of the map is C1, and the second the next semitone
  expect(new Set(notes.map((n) => n.note))).toEqual(new Set([24, 25]))
  expect(notes.every((n) => n.clip === clips[0]!.id)).toBe(true)
  // the instrument of the word is named, so its scope can show the note
  expect(notes.find((n) => n.note === 24)!.instrument).toBe('beep')
  expect(notes.find((n) => n.note === 25)!.instrument).toBe('boop')
  // two events in a cycle of a quarter second: 125 ms each
  expect(notes[0]!.length).toBeCloseTo(125, -1)
  const now = performance.timeOrigin + performance.now()
  expect(Math.abs(notes.at(-1)!.at - now)).toBeLessThan(1500)
  // asking takes them: the next call has only what was made since
  expect((await sandbox!.live()).notes.length).toBeLessThan(notes.length)
})
