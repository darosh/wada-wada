import { expect, test } from 'vite-plus/test'
import { MidiError, readMidi } from '../src/index.ts'
import { midiFile, note } from './support/write.ts'

test('format 0: channels 1 and 10 are two clips', () => {
  const data = readMidi(
    midiFile({
      format: 0,
      tracks: [{ events: [...note(0, 48, 60, 0), ...note(0, 24, 36, 9)] }],
    }),
  )
  expect(data.format).toBe(0)
  expect(data.clips.map((c) => c.channel).toSorted((a, b) => a - b)).toEqual([0, 9])
  expect(data.clips.find((c) => c.channel === 9)!.notes).toEqual([{ start: 0, end: 24, midi: 36 }])
})

test('format 1: one track with channels 3 and 4 gives two clips of the same track', () => {
  const data = readMidi(
    midiFile({
      tracks: [
        { events: [] },
        { name: 'Keys', events: [...note(0, 24, 60, 2), ...note(24, 24, 64, 3)] },
      ],
    }),
  )
  expect(data.trackCount).toBe(2)
  expect(data.clips).toHaveLength(2)
  expect(data.clips.map((c) => [c.track, c.channel])).toEqual([
    [1, 2],
    [1, 3],
  ])
  expect(data.clips[0]!.name).toBe('Keys')
})

test('a note on with velocity 0 closes the note', () => {
  const data = readMidi(
    midiFile({
      tracks: [
        {
          events: [
            { tick: 0, type: 'on', note: 60, velocity: 80 },
            { tick: 30, type: 'on', note: 60, velocity: 0 },
          ],
        },
      ],
    }),
  )
  expect(data.clips[0]!.notes).toEqual([{ start: 0, end: 30, midi: 60 }])
})

test('the same pitch struck again while held closes the first note at the second strike', () => {
  const data = readMidi(
    midiFile({
      tracks: [
        {
          events: [
            { tick: 0, type: 'on', note: 60 },
            { tick: 20, type: 'on', note: 60 },
            { tick: 50, type: 'off', note: 60 },
          ],
        },
      ],
    }),
  )
  expect(data.clips[0]!.notes).toEqual([
    { start: 0, end: 20, midi: 60 },
    { start: 20, end: 50, midi: 60 },
  ])
})

test('a note without a note off ends with the track', () => {
  const data = readMidi(
    midiFile({
      tracks: [
        {
          events: [
            { tick: 0, type: 'on', note: 60 },
            { tick: 40, type: 'on', note: 64 },
            { tick: 40, type: 'off', note: 64 },
          ],
        },
      ],
    }),
  )
  expect(data.clips[0]!.notes).toContainEqual({ start: 0, end: 40, midi: 60 })
})

test('tempo, signature and program are read', () => {
  const data = readMidi(
    midiFile({
      ticksPerBeat: 480,
      tracks: [
        {
          events: [
            { tick: 0, type: 'tempo', value: 500000 },
            { tick: 0, type: 'sig', numerator: 3, denominator: 4 },
            { tick: 0, type: 'program', channel: 0, value: 33 },
            ...note(0, 480, 40),
          ],
        },
      ],
    }),
  )
  expect(data.ticksPerBeat).toBe(480)
  expect(data.tempos).toEqual([{ tick: 0, microsecondsPerBeat: 500000 }])
  expect(data.signatures).toEqual([{ tick: 0, numerator: 3, denominator: 4 }])
  expect(data.clips[0]!.program).toBe(33)
})

test('a file with only a tempo track has no clips', () => {
  const data = readMidi(
    midiFile({ tracks: [{ events: [{ tick: 0, type: 'tempo', value: 500000 }] }] }),
  )
  expect(data.clips).toEqual([])
})

test('bytes that are not a MIDI file are refused', () => {
  expect(() => readMidi(new Uint8Array([1, 2, 3]))).toThrow(MidiError)
  expect(() => readMidi(new Uint8Array([1, 2, 3]))).toThrow(/^not a MIDI file/)
  expect(() => readMidi(new TextEncoder().encode('hello, this is text'))).toThrow(
    /^not a MIDI file/,
  )
})

test('a damaged file is refused', () => {
  const bytes = midiFile({ tracks: [{ events: note(0, 24, 60) }] })
  expect(() => readMidi(bytes.slice(0, bytes.length - 6))).toThrow(/^damaged MIDI file/)
})

test('a file over 2 MB is refused', () => {
  expect(() => readMidi(new Uint8Array(2 * 1024 * 1024 + 1))).toThrow('file is larger than 2 MB')
})
