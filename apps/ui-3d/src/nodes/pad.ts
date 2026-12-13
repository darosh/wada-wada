// A pad: one square to press, which plays the note it is set to. The note is the only value.
import { PICTURE } from '../config.ts'
import { rectData } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import type { Shape } from './shape.ts'

interface Pad {
  /** A MIDI note, 60 is middle C. */
  pitch: number
  /** The pointer is down on it, which is only of the view. */
  held?: boolean
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** `60` is `C4`. */
export const noteName = (note: number) => `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`

/** Pixels of a drag for one semitone. */
const PER_NOTE = 8

const clamp = (note: number) => Math.max(0, Math.min(127, Math.round(note)))

/** Half the side of the square, in discs. */
const HALF = PICTURE.high * 0.85 * 1.15

function shapes({ held }: Pad, { theme, palette, off, hover }: Look): Shape[] {
  // the colours of a white key
  const color = held ? theme.marker : off.has('pitch') ? palette.offText : palette.text
  const edge = hover ? palette.text : palette.track
  return [
    { key: 'edge', color: edge, layer: 0, ...rectData(-HALF, -HALF, 2 * HALF, 2 * HALF) },
    {
      key: 'pad',
      color,
      layer: 1,
      ...rectData(
        -HALF + PICTURE.level,
        -HALF + PICTURE.level,
        2 * HALF - 2 * PICTURE.level,
        2 * HALF - 2 * PICTURE.level,
      ),
    },
  ]
}

function step(_param: string, from: Pad, pixels: number): Pad {
  return { ...from, pitch: clamp(from.pitch + pixels / PER_NOTE) }
}

export const pad: NodeKind<Pad> = {
  params: ['pitch'],
  props: [],
  // a pad is not in the code and has no live values: the scene takes its note from the graph
  read: () => undefined,
  shapes,
  step,
  anchors: ({ pitch }) => [
    {
      param: 'pitch',
      text: `pitch ${noteName(pitch)}`,
      x: HALF + PICTURE.pointer,
      y: 0,
      slot: { side: 'right', level: -0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.abs(x) <= HALF && Math.abs(y) <= HALF ? 'pitch' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : 'upDown'),
  drag: (_zone, from, { y }, off) => (off.has('pitch') ? from : step('pitch', from, y)),
}

/** Whether a place of the disc is on the square. */
export const onPad = (at: { x: number; y: number }) => pad.zoneAt(at, false) !== undefined
