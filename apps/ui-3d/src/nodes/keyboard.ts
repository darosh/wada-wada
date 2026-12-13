// The keys on a keyboard of the graph.
import { KEYS } from '../config.ts'
import { rectData } from '../solid.ts'
import type { Palette, Theme } from '../theme.ts'
import type { Shape } from './shape.ts'

const WHITE = 7
/** The white keys that a black one follows. */
const BLACK = [0, 1, 3, 4, 5]
/** The note of each white key, from middle C. */
const NOTES = [60, 62, 64, 65, 67, 69, 71]
/** From the lower to the upper end of a white and of a black key, in discs, y up. */
const LONG = { from: -0.6, to: 0.6 }
const SHORT = { from: -0.12, to: 0.6 }

/** Where the keys are on a keyboard that reaches `reach` to each side of its middle. */
function keysOf(reach: number) {
  const left = KEYS.inset - reach
  const width = (-2 * left) / WHITE
  return [
    // black ones first: they are on top of the white ones
    ...BLACK.map((i) => ({
      key: `black ${i}`,
      note: NOTES[i]! + 1,
      x: left + (i + 0.68) * width,
      width: width * 0.64,
      ...SHORT,
    })),
    ...NOTES.map((note, i) => ({
      key: `white ${i}`,
      note,
      x: left + i * width,
      width,
      ...LONG,
    })),
  ]
}

/** The MIDI note of the key at a place of a keyboard, in discs, y down. */
export const keyAt = ({ x, y }: { x: number; y: number }, reach: number): number | undefined =>
  keysOf(reach).find((k) => x >= k.x && x < k.x + k.width && -y >= k.from && -y <= k.to)?.note

/** An octave of keys, with the note that is held lit. */
export function keyShapes(reach: number, theme: Theme, palette: Palette, down?: number): Shape[] {
  return keysOf(reach).map(({ key, note, x, width, from, to }) => {
    const black = key.startsWith('black')
    // a gap between white keys, which a press does not fall into
    const gap = black ? 0 : KEYS.gap
    return {
      key,
      color: note === down ? theme.marker : black ? palette.cap : palette.text,
      layer: black ? 1 : 0,
      ...rectData(x + gap, from, width - 2 * gap, to - from),
    }
  })
}
