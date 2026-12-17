// The name of what is held: a note, or a chord. The chords come from tonal, which knows
// their names and the inversions; this only turns notes into what it takes and back.
import { detect } from '@tonaljs/chord-detect'
import { midiToNoteName } from '@tonaljs/midi'
import { noteName } from './nodes/pad.ts'

/** The last answer: a moving picture asks again for the same notes on every frame. */
let last = { key: '', name: '' }

/**
 * What the held notes are called: nothing for none, the note for one, a chord with its
 * lowest note after a slash when that is not the root, and else the notes from the lowest.
 */
export function chordName(notes: readonly number[]): string {
  const sorted = [...new Set(notes)].toSorted((a, b) => a - b)
  const key = sorted.join()
  if (key === last.key) return last.name
  const names = sorted.map((n) => midiToNoteName(n, { sharps: true }))
  const name =
    sorted.length < 2
      ? sorted.length
        ? noteName(sorted[0]!)
        : ''
      : (detect(names)[0] ?? sorted.map(noteName).join(' '))
  last = { key, name }
  return name
}
