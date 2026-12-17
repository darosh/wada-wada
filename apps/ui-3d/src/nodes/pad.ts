// A pad: one square to press, which plays the note it is set to. The note is the only value.
import { PICTURE } from '../config.ts'
import { discData, rectData } from '../solid.ts'
import type { Palette, Theme } from '../theme.ts'
import type { Look, NodeKind } from './kind.ts'
import type { Shape } from './shape.ts'

interface Pad {
  /** A MIDI note, 60 is middle C. */
  pitch: number
  /** The pointer is down on it, which is only of the view. */
  held?: boolean
  /** The notes that other nodes are sending to it now, which is only of the view. */
  monitored?: readonly number[]
  /** It passes on the notes that it is sent. On, unless it says so. */
  thru?: boolean
}

/** The relative luminance of a hex colour. */
function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast of two hex colours: 1 to 21. */
function contrast(a: string, b: string) {
  const [x, y] = [light(a), light(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/**
 * The colour of the dot that tells a note is sent to a key or a pad, on a surface of this
 * colour: the marker of the theme if that shows on it, else whichever colour of the node
 * does. It is on white keys, black keys and keys that are held, so it is chosen each time.
 */
export function dotColor(surface: string, theme: Theme, palette: Palette) {
  const choices = [palette.cap, palette.text, theme.background]
  return choices.toSorted((a, b) => contrast(b, surface) - contrast(a, surface))[0]!
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** `60` is `C4`. */
export const noteName = (note: number) => `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`

/** Pixels of a drag for one semitone. */
const PER_NOTE = 8

const clamp = (note: number) => Math.max(0, Math.min(127, Math.round(note)))

/** Half the side of the square, in discs. */
const HALF = PICTURE.high * 0.85 * 1.15

/** A note of the pad is a note of its key, on any octave. */
const sounds = ({ pitch, monitored = [] }: Pad) => monitored.some((n) => n % 12 === pitch % 12)

function shapes(values: Pad, { theme, palette, off, hover }: Look): Shape[] {
  const { held } = values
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
    // at the bottom of it, as on a key
    ...(sounds(values)
      ? [
          {
            key: 'dot',
            color: dotColor(color, theme, palette),
            layer: 2,
            ...discData(0, -HALF + PICTURE.level + HALF * 0.6, HALF * 0.4, 16),
          },
        ]
      : []),
  ]
}

function step(param: string, from: Pad, pixels: number): Pad {
  if (param !== 'pitch') return from
  return { ...from, pitch: clamp(from.pitch + pixels / PER_NOTE) }
}

export const pad: NodeKind<Pad> = {
  params: ['pitch'],
  props: ['thru'],
  // a pad is not in the code and has no live values: the scene takes its note from the graph
  read: () => undefined,
  shapes,
  step,
  anchors: ({ pitch, thru = true }) => [
    {
      param: 'pitch',
      text: `pitch ${noteName(pitch)}`,
      x: HALF + PICTURE.pointer,
      y: 0,
      slot: { side: 'right', level: -0.9 },
    },
    {
      param: 'thru',
      text: thru ? 'thru on' : 'thru off',
      x: HALF + PICTURE.pointer,
      y: 0.3,
      slot: { side: 'right', level: 0.9 },
    },
  ],
  zoneAt: ({ x, y }) => (Math.abs(x) <= HALF && Math.abs(y) <= HALF ? 'pitch' : undefined),
  cursor: (zone, off) => (off.has(zone) ? undefined : zone === 'thru' ? 'select' : 'upDown'),
  drag: (zone, from, { y }, off) =>
    zone !== 'pitch' || off.has('pitch') ? from : step('pitch', from, y),
  click: (zone, from) => (zone === 'thru' ? { ...from, thru: !(from.thru ?? true) } : undefined),
}

/** Whether a place of the disc is on the square. */
export const onPad = (at: { x: number; y: number }) => pad.zoneAt(at, false) !== undefined
