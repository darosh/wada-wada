import { expect, test } from 'vite-plus/test'
import { meterOf, noteName, readMidi, toBarClips } from '../src/index.ts'
import { midiFile, note, type EventSpec } from './support/write.ts'

const load = (
  events: EventSpec[],
  extra: Partial<Parameters<typeof midiFile>[0]> = {},
  name?: string,
) => readMidi(midiFile({ ...extra, tracks: [{ name, events }] }))

test('note names', () => {
  expect(noteName(60)).toBe('c4')
  expect(noteName(61)).toBe('c#4')
  expect(noteName(36)).toBe('c2')
  expect(noteName(21)).toBe('a0')
})

test('4/4 at 120 bpm is half a cycle per second', () => {
  const m = meterOf(load([{ tick: 0, type: 'tempo', value: 500000 }, ...note(0, 24, 60)]))
  expect(m.quarters).toBe(4)
  expect(m.signature).toBe('4/4')
  expect(m.bpm).toBe(120)
  expect(m.cps).toBe(0.5)
  expect(m.shift).toBe(0)
})

test('no tempo and no signature mean 120 bpm in 4/4', () => {
  const m = meterOf(load(note(0, 24, 60)))
  expect([m.quarters, m.bpm]).toEqual([4, 120])
})

test('3/4 and 6/8 are three quarters', () => {
  for (const [numerator, denominator] of [
    [3, 4],
    [6, 8],
  ] as const) {
    const m = meterOf(load([{ tick: 0, type: 'sig', numerator, denominator }, ...note(0, 24, 60)]))
    expect(m.quarters).toBe(3)
  }
  const five = meterOf(
    load([{ tick: 0, type: 'sig', numerator: 5, denominator: 4 }, ...note(0, 24, 60)]),
  )
  expect(five.quarters).toBe(5)
})

test('the signature that covers the most time wins, and a pickup is padded at the front', () => {
  // 1/4 for the first beat, then 4/4: the bars begin at beat 1
  const data = load(
    [
      { tick: 0, type: 'sig', numerator: 1, denominator: 4 },
      { tick: 96, type: 'sig', numerator: 4, denominator: 4 },
      ...note(0, 48, 60), // the pickup
      ...note(96, 48, 62), // the first beat of the first full bar
      ...note(96 + 4 * 96, 48, 64), // and one more bar of 4/4
    ],
    { ticksPerBeat: 96 },
  )
  const m = meterOf(data)
  expect(m.quarters).toBe(4)
  expect(m.shift).toBe(3 * 96)
  const [clip] = toBarClips(data, m)
  // the pickup is at the end of bar 0, the first full bar is bar 1
  expect(Math.floor(clip!.notes[0]!.on / 96)).toBe(0)
  expect(clip!.notes[0]!.on % 96).toBe(72)
  expect(clip!.notes[1]!.on).toBe(96)
  expect(clip!.bars).toBe(3)
})

test('the first tempo is used and changes are counted', () => {
  const m = meterOf(
    load([
      { tick: 0, type: 'tempo', value: 600000 },
      { tick: 96, type: 'tempo', value: 300000 },
      ...note(0, 24, 60),
    ]),
  )
  expect(m.bpm).toBe(100)
  expect(m.tempoChanges).toBe(1)
})

test('ticks become 24 per quarter, whatever the file resolution', () => {
  const data = load([...note(480, 240, 60), ...note(1920, 120, 62)], { ticksPerBeat: 480 })
  const [clip] = toBarClips(data, meterOf(data))
  expect(clip!.notes).toEqual([
    { on: 24, dur: 12, p: 'c4' },
    { on: 96, dur: 6, p: 'd4' },
  ])
  expect(clip!.bars).toBe(2)
})

test('a very short note keeps a length of one tick', () => {
  const data = load(note(0, 1, 60), { ticksPerBeat: 960 })
  expect(toBarClips(data, meterOf(data))[0]!.notes[0]!.dur).toBe(1)
})

test('clips are named after the track, or by track and channel, drums for channel 10', () => {
  const data = readMidi(
    midiFile({
      tracks: [
        { name: 'Bass', events: note(0, 24, 40, 0) },
        { events: [...note(0, 24, 60, 2), ...note(0, 24, 62, 3)] },
        { events: note(0, 24, 36, 9) },
      ],
    }),
  )
  expect(toBarClips(data, meterOf(data)).map((c) => c.name)).toEqual([
    'Bass',
    'track 2 ch 3',
    'track 2 ch 4',
    'drums (ch 10)',
  ])
})

test('a track name shared by two channels gets the channel', () => {
  const data = load([...note(0, 24, 60, 0), ...note(0, 24, 62, 1)], {}, 'Keys')
  expect(toBarClips(data, meterOf(data)).map((c) => c.name)).toEqual(['Keys ch 1', 'Keys ch 2'])
})
