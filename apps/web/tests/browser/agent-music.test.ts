// What an agent does with notes and MIDI files: optimize, and the step importMidi.
import { expect, test } from 'vite-plus/test'
import { act } from '../../src/agent/act.ts'
import { midiOf, optimize } from '../../src/agent/music.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const varlen = (n: number) => {
  const bytes = [n & 0x7f]
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80)
  return bytes
}

/** A format 0 file, 96 ticks to the beat, of notes [tick, length, midi note]. */
function smf(notes: [number, number, number][]): Uint8Array {
  const events = notes
    .flatMap(([tick, length, note]) => [
      { tick, order: 1, data: [0x90, note, 90] },
      { tick: tick + length, order: 0, data: [0x80, note, 0] },
    ])
    .toSorted((a, b) => a.tick - b.tick || a.order - b.order)
  const track = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20]
  let last = 0
  for (const e of events) {
    track.push(...varlen(e.tick - last), ...e.data)
    last = e.tick
  }
  track.push(0, 0xff, 0x2f, 0)
  const n = track.length
  return Uint8Array.from([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96].concat([
      0x4d,
      0x54,
      0x72,
      0x6b,
      n >>> 24,
      (n >> 16) & 255,
      (n >> 8) & 255,
      n & 255,
    ]),
    ...track,
  ])
}
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const phrase = Array.from({ length: 8 }, (_, b): [number, number, number][] => [
  [b * 384, 96, 60],
  [b * 384 + 192, 96, 64],
]).flat()

const code = `import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

test('notes are named by number or by name', () => {
  expect([60, 'c4', 'C4', 'f#3', 'Bb2', 'c-1', 'h4', 128, 1.5, null].map(midiOf)).toEqual([
    60,
    60,
    60,
    54,
    46,
    0,
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

test('optimize makes repeats short, and tells how much it kept', async () => {
  const notes = Array.from({ length: 16 }, (_, b) => [
    { at: b * 4, length: 1, note: 'c4' },
    { at: b * 4 + 2, length: 1, note: 64 },
  ]).flat()
  const result = await optimize({ notes })
  if (!result.ok) throw new Error(result.error.message)
  expect(result.bars).toBe(16)
  expect(result.fidelity).toBe(1)
  expect(result.source).toBe(result.pattern)
  expect(result.pattern).toMatch(/[!*]/)
  expect(result.chars.after).toBeLessThan(result.chars.before / 3)
})

test('optimize gives an array for notes that overlap, and refuses what it can not read', async () => {
  const chord = await optimize({
    notes: [
      { at: 0, length: 4, note: 'c3' },
      { at: 1, length: 4, note: 'e4' },
    ],
  })
  if (!chord.ok) throw new Error(chord.error.message)
  expect(Array.isArray(chord.source)).toBe(true)
  expect((chord.source as string[]).join(', ')).toBe(chord.pattern)
  for (const bad of [
    { notes: [] },
    { notes: [{ at: 0, length: 1, note: 'x9' }] },
    { notes: [{ at: -1, length: 1, note: 60 }] },
    { notes: [{ at: 0, length: 1, note: 60 }], fidelity: 0.1 },
    { notes: [{ at: 0, length: 1, note: 60 }], quartersPerBar: 0 },
    { notes: [{ at: 0, length: 9, note: 60 }], bars: 1 },
  ]) {
    const result = await optimize(bad as never)
    expect(result.ok).toBe(false)
  }
})

test('importMidi writes the clips and tells what it did; undo takes them back', async () => {
  const session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code, true)
  const result = await act(w, { steps: [{ action: 'importMidi', base64: base64(smf(phrase)) }] })
  if (!result.ok) throw new Error(result.error.message)
  const [step] = result.steps
  expect(step!.ok).toBe(true)
  expect(step!.imported).toMatchObject({
    meter: '4/4',
    bpm: 120,
    clips: [{ name: 'track 1 ch 1', bars: 8 }],
  })
  expect(w.code).toContain('new GainNode(ctx, { gain: 0.5 })')
  expect(w.code).not.toContain('autostart')
  expect(w.code).toContain('name: "track 1 ch 1"')
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(code)
})

test('importMidi refuses what is not a file, and changes nothing', async () => {
  const session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code, true)
  for (const base64 of ['', '%%%', btoa('this is text')]) {
    const result = await act(w, { steps: [{ action: 'importMidi', base64 }] })
    if (!result.ok) throw new Error(result.error.message)
    expect(result.steps[0]!.ok).toBe(false)
  }
  const bad = await act(w, {
    steps: [{ action: 'importMidi', base64: base64(smf(phrase)), fidelity: 3 }],
  })
  expect(bad.ok && bad.steps[0]!.error?.code).toBe('bad-step')
  expect(w.code).toBe(code)
})
