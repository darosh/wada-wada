// A keyboard of the graph: its keys, and the two values that set which of them it has.
import { BALL, KEYS, NODE } from '../config.ts'
import { discData, rectData } from '../solid.ts'
import type { Palette, Theme } from '../theme.ts'
import type { NodeKind } from './kind.ts'
import { dotColor, noteName } from './pad.ts'
import type { Shape } from './shape.ts'

interface Keyboard {
  /** The lowest key, as a MIDI note: 60 is middle C. */
  pitch: number
  /** How many semitones it reaches up from there: 12 is C to C. */
  range: number
  /** The notes of the keys that are held, which is only of the view. */
  down?: readonly number[]
  /** The notes that other nodes are sending to it now, which is only of the view. */
  monitored?: readonly number[]
  /** It passes on the notes that it is sent. On, unless it says so. */
  thru?: boolean
}

/** C to C. */
export const DEFAULT = { pitch: 60, range: 12 }
/** The most semitones from the lowest key to the highest. */
const MOST = 48

/** From the lower to the upper end of a white and of a black key, in discs, y up. */
const LONG = { from: -0.6, to: 0.6 }
const SHORT = { from: -0.12, to: 0.6 }

/** How much narrower a white key is than a seventh of the keyboard. */
const NARROW = 0.8

/** Above the middle, in discs: past the outline of a selected node. */
const ABOVE = 0.15 + BALL.radius / NODE.radius

/** A black key is this much of the width of a white one. */
const BLACK = 0.64
const BLACKS = new Set([1, 3, 6, 8, 10])
const isBlack = (note: number) => BLACKS.has(note % 12)

/** Where the keys are on a keyboard that reaches `reach` to each side of its middle. */
function keysOf(reach: number, { pitch, range }: Pick<Keyboard, 'pitch' | 'range'>) {
  const notes = Array.from({ length: range + 1 }, (_, i) => pitch + i)
  const whites = notes.filter((n) => !isBlack(n)).length
  // a black key at an end sticks out half its width past the white ones
  const ends = Number(isBlack(notes[0]!)) + Number(isBlack(notes.at(-1)!))
  const space = 2 * (reach - KEYS.inset)
  const units = whites + BLACK * ends
  // the keys narrow to fit, and a keyboard of few keys is in the middle
  const width = Math.min((NARROW * space) / 7, space / units)
  const wide = width * BLACK
  const left = -(width * units) / 2 + (isBlack(notes[0]!) ? wide / 2 : 0)
  const keys: { key: string; note: number; x: number; width: number; from: number; to: number }[] =
    []
  let seen = 0
  for (const note of notes) {
    if (!isBlack(note)) {
      keys.push({ key: `white ${note}`, note, x: left + seen * width, width, ...LONG })
      seen++
    } else {
      // centered on the line between two white keys
      keys.push({
        key: `black ${note}`,
        note,
        x: left + seen * width - wide / 2,
        width: wide,
        ...SHORT,
      })
    }
  }
  // black ones first: they are on top of the white ones
  return keys.toSorted(
    (a, b) => Number(b.key.startsWith('black')) - Number(a.key.startsWith('black')),
  )
}

/** The MIDI note of the key at a place of a keyboard, in discs, y down. */
export const keyAt = (
  { x, y }: { x: number; y: number },
  reach: number,
  layout: Pick<Keyboard, 'pitch' | 'range'> = DEFAULT,
): number | undefined =>
  keysOf(reach, layout).find((k) => x >= k.x && x < k.x + k.width && -y >= k.from && -y <= k.to)
    ?.note

/** The width of a dot that tells a note is sent to a key, in black keys. */
const DOT = 0.66

/** The keys, with the note that is held lit, and a dot on each key of a note that is sent to it. */
export function keyShapes(
  reach: number,
  theme: Theme,
  palette: Palette,
  down: readonly number[] = [],
  layout: Pick<Keyboard, 'pitch' | 'range'> = DEFAULT,
  monitored: readonly number[] = [],
): Shape[] {
  const keys = keysOf(reach, layout)
  // on any octave: it is the note of the key, and not its pitch
  const heard = new Set(monitored.map((n) => n % 12))
  // a black key is a part of a white one wide, and the dot is the same on both
  const radius = (DOT * BLACK * (keys.find((k) => k.key.startsWith('white'))?.width ?? 0)) / 2
  const shapes: Shape[] = []
  for (const { key, note, x, width, from, to } of keys) {
    const black = key.startsWith('black')
    // a gap between white keys, which a press does not fall into
    const gap = black ? 0 : KEYS.gap
    const lit = down.includes(note)
    const color = lit ? theme.marker : black ? palette.cap : palette.text
    shapes.push({
      key,
      color,
      layer: black ? 1 : 0,
      ...rectData(x + gap, from, width - 2 * gap, to - from),
    })
    // at the bottom of the key, over it, and of a colour that can be told from it
    if (heard.has(note % 12))
      shapes.push({
        key: `dot ${note}`,
        color: dotColor(color, theme, palette),
        layer: 2,
        ...discData(
          x + width / 2,
          from + radius + radius / 2 + (black ? radius / 4 : 0),
          radius,
          16,
        ),
      })
  }
  return shapes
}

/** Pixels of a drag for one semitone. */
const PER_NOTE = 8

/** The top key is a MIDI note too. */
const fit = ({ pitch, range, ...rest }: Keyboard): Keyboard => {
  const span = Math.max(1, Math.min(MOST, Math.round(range)))
  return { ...rest, range: span, pitch: Math.max(0, Math.min(127 - span, Math.round(pitch))) }
}

function step(param: string, from: Keyboard, pixels: number): Keyboard {
  if (param === 'thru') return from
  return param === 'range'
    ? fit({ ...from, range: from.range + pixels / PER_NOTE })
    : fit({ ...from, pitch: from.pitch + pixels / PER_NOTE })
}

export const keyboard: NodeKind<Keyboard> = {
  params: ['pitch', 'range'],
  props: ['thru'],
  // a keyboard is not in the code and has no live values: the scene takes them from the graph
  read: () => undefined,
  // the keys are drawn by the scene, which knows how wide the node is
  shapes: ({ pitch, range, down, monitored }, { theme, palette, reach }) =>
    keyShapes(reach ?? 3, theme, palette, down, { pitch, range }, monitored),
  // the values are on the names around it: its face is for playing
  // on the cell at each end, with the lines level above the outline of the node
  anchors: ({ pitch, range, thru = true }, half = 0) => [
    {
      param: 'pitch',
      text: `pitch ${noteName(pitch)}`,
      x: -half,
      y: -0.6,
      slot: { side: 'left', level: -ABOVE },
    },
    {
      param: 'range',
      text: `range ${range}`,
      x: half,
      y: -0.6,
      slot: { side: 'right', level: -ABOVE },
    },
    // below it, where the notes it is sent are passed on or not
    {
      param: 'thru',
      text: thru ? 'thru on' : 'thru off',
      x: -half,
      y: 0.6,
      slot: { side: 'left', level: ABOVE },
    },
  ],
  zoneAt: () => undefined,
  cursor: (zone, off) => (zone === 'thru' && !off.has(zone) ? 'select' : undefined),
  step,
  drag: (_zone, from) => from,
  click: (zone, from) => (zone === 'thru' ? { ...from, thru: !(from.thru ?? true) } : undefined),
}
