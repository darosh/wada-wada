import { expect, test } from 'vite-plus/test'
import { chordName } from '../src/chord.ts'

test('nothing, one note, and a few notes that are no chord', () => {
  expect(chordName([])).toBe('')
  expect(chordName([60])).toBe('C4')
  expect(chordName([60, 61])).toBe('C4 C#4')
})

test('triads and sevenths, in any octave and order', () => {
  expect(chordName([60, 64, 67])).toBe('CM')
  expect(chordName([69, 72, 76])).toBe('Am')
  expect(chordName([67 + 12, 59, 62])).toBe('GM/B')
  expect(chordName([55, 59, 62])).toBe('GM')
  expect(chordName([60, 64, 67, 70])).toBe('C7')
  expect(chordName([62, 65, 69, 72])).toBe('Dm7')
  expect(chordName([60, 64, 67, 71])).toBe('Cmaj7')
  expect(chordName([60, 63, 66])).toBe('Cdim')
  expect(chordName([60, 67])).toBe('C5')
  // a note twice is no different
  expect(chordName([60, 64, 67, 72, 76])).toBe('CM')
})

test('a chord with another note below is a slash chord', () => {
  expect(chordName([52, 60, 67])).toBe('CM/E')
  expect(chordName([55, 60, 64])).toBe('CM/G')
})
