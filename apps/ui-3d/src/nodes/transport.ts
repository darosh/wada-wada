// A transport: the button to play it and stop it, its tempo on the arc above, and the beats of its bar as marks below, the beat that
// it is at lit. The tempo is set here while the code runs, and the code is not changed by it: the number in the code is where it
// starts.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS } from '../config.ts'
import { polygonData, rectData } from '../solid.ts'
import { onButton } from './clip.ts'
import type { NodeKind } from './kind.ts'
import { blinking, control, onArc, onZone, typeMarks, type Shape } from './shape.ts'

type State = 'off' | 'stopped' | 'starting' | 'playing'

interface Transport {
  /** What is not known yet, as the code starts, looks as it does while the code does not run. */
  state?: State
  /** The button is lit: it blinks while a start is waited for. Only of the view. */
  lit?: boolean
  bpm?: number
  bar?: number
  /** From 1. */
  beatInBar?: number
  /** Beats of a bar. */
  beats?: number
  /** The note that a beat is: 4 for a quarter. */
  unit?: number
}

export const BPM = { min: 20, max: 300 }
/** Beats of a bar, when the code does not say. */
const BEATS = 4
/** The note of a beat, when the code does not say. */
const UNIT = 4

const rounded = (bpm: number) => Math.round(bpm * 10) / 10
const clamped = (bpm: number) => Math.min(BPM.max, Math.max(BPM.min, rounded(bpm)))
const bpmX = (bpm: number) => Math.min(1, Math.max(0, (bpm - BPM.min) / (BPM.max - BPM.min)))

/** The name of each beat of a bar, the marks of the arc. */
const names = (beats: number) => Array.from({ length: beats }, (_, i) => String(i + 1))

/** The button is that of a clip: the stop sign while it is stopped, the triangle while it plays. */
function button(state: State, color: string): Shape {
  const shape =
    state === 'playing' || state === 'starting'
      ? polygonData([
          [-0.22 + 0.02, 0.34],
          [-0.22 + 0.02, -0.34],
          [0.38 + 0.02, 0],
        ])
      : rectData(-0.26, -0.26, 0.52, 0.52)
  return { key: 'button', color, layer: 1, ...shape }
}

export const transport: NodeKind<Transport> = {
  params: ['bpm'],
  props: [],
  read: ({ transport: found }: NodeLive) =>
    found
      ? {
          state: found.playing ? 'playing' : found.starting ? 'starting' : 'stopped',
          lit: !found.starting || found.playing || blinking(),
          bpm: found.bpm,
          bar: found.bar,
          beatInBar: found.beatInBar,
          beats: found.signature[0],
          unit: found.signature[1],
        }
      : undefined,
  shapes(
    { state = 'off', lit: shown = true, bpm = 120, beatInBar, beats = BEATS },
    { palette, off, hover },
  ) {
    const lit = (zone: string) => (hover === zone ? palette.off : undefined)
    return [
      button(
        state,
        hover === 'button' && state !== 'off'
          ? palette.off
          : state === 'off' || !shown
            ? palette.offText
            : palette.text,
      ),
      ...control(
        'bpm',
        ARCS.upper,
        bpmX(bpm),
        palette[off.has('bpm') ? 'off' : 'control'],
        palette,
        lit('bpm'),
      ),
      // the beat that it is at stands out, as the type of an oscillator does
      ...typeMarks(
        names(beats),
        state === 'playing' ? String(beatInBar) : '',
        palette,
        false,
        undefined,
        ARCS.beats,
      ),
    ]
  },
  anchors: ({ state = 'off', bpm = 120, bar, beatInBar, beats = BEATS, unit = UNIT }) => [
    {
      param: 'bpm',
      text: `${rounded(bpm)} BPM`,
      ...onArc(ARCS.upper, bpmX(bpm)),
      slot: { side: 'left', level: -1.4 },
    },
    {
      // where it is: only told, there is nothing to set
      param: 'position',
      text: state === 'off' || bar === undefined ? 'bar' : `bar ${bar}:${beatInBar}`,
      ...onArc(ARCS.beats, state === 'playing' && beatInBar ? (beatInBar - 0.5) / beats : 0.5),
      slot: { side: 'left', level: 1.3 },
    },
    {
      // the signature: told, as the code says it (there is nothing to set on the node)
      param: 'signature',
      text: `${beats}/${unit}`,
      ...onArc(ARCS.beats, 0.5),
      slot: { side: 'right', level: 1.3 },
    },
  ],
  // the tempo cannot be set while the code does not run, as there is nothing to set it on
  unused: ({ state = 'off' }) => ['position', 'signature', ...(state === 'off' ? ['bpm'] : [])],
  idle: { state: 'off' },
  zoneAt: (at) => (onButton(at) ? 'button' : onZone(at, ARCS.upper) ? 'bpm' : undefined),
  cursor: (zone, off) =>
    zone === 'button' ? 'turn' : zone === 'bpm' && !off.has('bpm') ? 'across' : undefined,
  step: (param, from, pixels) =>
    param === 'bpm' && from.bpm !== undefined
      ? { ...from, bpm: clamped(from.bpm + pixels / 2) }
      : from,
  drag: (zone, from, by, off) =>
    zone === 'bpm' && !off.has('bpm') && from.bpm !== undefined
      ? { ...from, bpm: clamped(from.bpm + by.x / 2) }
      : from,
}
