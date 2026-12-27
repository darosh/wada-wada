import { expect, test } from 'vite-plus/test'
import {
  Cancelled,
  importMidi,
  MidiError,
  WORK_UNITS,
  type Progress,
  type Stage,
} from '../src/index.ts'
import { expandMini } from './support/oracle.ts'
import { midiFile, note, type EventSpec } from './support/write.ts'

/** `bars` bars of 4/4 at 96 ticks to the beat, a short phrase in each. */
function phrase(bars: number, midi: number, channel = 0): EventSpec[] {
  const events: EventSpec[] = []
  for (let b = 0; b < bars; b++) {
    events.push(...note(b * 384, 96, midi, channel), ...note(b * 384 + 192, 96, midi + 4, channel))
  }
  return events
}

const song = () =>
  midiFile({
    tracks: [
      { name: 'Lead', events: [{ tick: 0, type: 'tempo', value: 500000 }, ...phrase(16, 60)] },
      { name: 'Bass', events: phrase(16, 36) },
      { events: phrase(16, 38, 9) },
    ],
  })

test('three clips come back in order, shorter than they were, with the progress of every stage', async () => {
  const seen: Progress[] = []
  const result = await importMidi(song(), { fidelity: 0.95 }, (p) => seen.push(p))
  expect(result.clips.map((c) => c.name)).toEqual(['Lead', 'Bass', 'drums (ch 10)'])
  expect(result.cps).toBe(0.5)
  expect(result.meter).toBe('4/4')
  for (const clip of result.clips) {
    expect(clip.chars.after).toBeLessThan(clip.chars.before)
    expect(clip.fidelity).toBe(1)
    expect(clip.notes).toBe(32)
    expect(clip.bars).toBe(16)
    expect(expandMini(clip.pattern as string, clip.bars)).toHaveLength(32)
  }
  const order: Stage[] = []
  for (const p of seen) if (order.at(-1) !== p.stage) order.push(p.stage)
  expect(order).toEqual(['read', 'split', 'convert', 'optimize', 'write'])
  const optimize = seen.filter((p) => p.stage === 'optimize')
  expect(optimize.at(-1)).toMatchObject({ done: 3 * WORK_UNITS, total: 3 * WORK_UNITS })
  expect(new Set(optimize.map((p) => p.total)).size).toBe(1)
  expect(optimize.map((p) => p.done)).toEqual(optimize.map((p) => p.done).toSorted((a, b) => a - b))
  expect(seen.every((p, i) => i === 0 || p.elapsedMs >= seen[i - 1]!.elapsedMs)).toBe(true)
})

test('voices that sound together are an array, and a clip with one voice is a string', async () => {
  const bytes = midiFile({
    tracks: [
      {
        name: 'Chords',
        events: [
          ...note(0, 384, 60),
          ...note(96, 384, 64),
          ...note(384, 384, 60),
          ...note(480, 384, 64),
        ],
      },
      { name: 'Single', events: phrase(2, 60) },
    ],
  })
  const [chords, single] = (await importMidi(bytes)).clips
  expect(Array.isArray(chords!.pattern)).toBe(true)
  expect((chords!.pattern as string[]).length).toBe(2)
  for (const voice of chords!.pattern as string[]) expect(voice).toMatch(/^\[.*\]\/3$/)
  expect(typeof single!.pattern).toBe('string')
  expect(expandMini((chords!.pattern as string[]).join(', '), 3)).toHaveLength(4)
})

test('a file with no notes is refused with a reason', async () => {
  const bytes = midiFile({ tracks: [{ events: [{ tick: 0, type: 'tempo', value: 500000 }] }] })
  await expect(importMidi(bytes)).rejects.toThrow(MidiError)
  await expect(importMidi(bytes)).rejects.toThrow('no notes in this file')
})

test('bytes that are not MIDI are refused', async () => {
  await expect(importMidi(new TextEncoder().encode('hello'))).rejects.toThrow(/^not a MIDI file/)
})

test('65 clips are too many', async () => {
  const tracks = Array.from({ length: 65 }, (_, i) => ({ events: note(0, 96, 40 + (i % 40)) }))
  await expect(importMidi(midiFile({ tracks }))).rejects.toThrow(
    'too many clips (65), the limit is 64',
  )
})

test('a clip of more than 1000 bars is refused, with its name', async () => {
  const bytes = midiFile({ tracks: [{ name: 'Epic', events: note(1001 * 384, 96, 60) }] })
  await expect(importMidi(bytes)).rejects.toThrow('Epic is 1002 bars long, the limit is 1000')
})

// about 0.6 s alone, but the full run loads every core: the work is the test, not an event
test(
  'more than 400 bars is a warning about the search for repeats',
  { timeout: 30_000 },
  async () => {
    const bytes = midiFile({ tracks: [{ name: 'Long', events: phrase(401, 60) }] })
    const result = await importMidi(bytes)
    expect(result.warnings.some((w) => w.includes('Long') && w.includes('greedy'))).toBe(true)
  },
)

test('changes of tempo are a warning, the first tempo is used', async () => {
  const bytes = midiFile({
    tracks: [
      {
        events: [
          { tick: 0, type: 'tempo', value: 600000 },
          { tick: 384, type: 'tempo', value: 300000 },
          ...phrase(4, 60),
        ],
      },
    ],
  })
  const result = await importMidi(bytes)
  expect(result.bpm).toBe(100)
  expect(result.warnings.some((w) => w.includes('tempo changes are ignored'))).toBe(true)
})

test('what is dropped is told', async () => {
  const result = await importMidi(song())
  expect(result.dropped).toContain('velocity')
})

test('cancelling stops the work and nothing is reported after it', async () => {
  const controller = new AbortController()
  const seen: Progress[] = []
  const run = importMidi(
    song(),
    {},
    (p) => {
      seen.push(p)
      if (p.stage === 'optimize' && p.done === 1) controller.abort()
    },
    controller.signal,
  )
  await expect(run).rejects.toThrow(Cancelled)
  expect(seen.at(-1)).toMatchObject({ stage: 'optimize', done: 1 })
})

test('a signal that is aborted already stops it at once', async () => {
  const controller = new AbortController()
  controller.abort()
  await expect(importMidi(song(), {}, undefined, controller.signal)).rejects.toThrow(Cancelled)
})

test('a name with quotes, a newline and comment marks comes back as it was', async () => {
  const name = 'a"\n*/${x}'
  const bytes = midiFile({ tracks: [{ name, events: phrase(2, 60) }] })
  expect((await importMidi(bytes)).clips[0]!.name).toBe(name)
})

test('it lets the event loop run', async () => {
  let fired = false
  setTimeout(() => (fired = true), 0)
  await importMidi(song())
  expect(fired).toBe(true)
})
