// A clip: a button to start it, and to stop it while it plays.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS, CLIP } from '../config.ts'
import { polygonData, rectData } from '../solid.ts'
import type { NodeKind } from './kind.ts'
import { blinking, onArc, typeMarks } from './shape.ts'

type State = 'off' | 'stopped' | 'queued' | 'playing' | 'stopping'

interface Clip {
  /** What is not known yet, as the code starts, looks as it does while the code does not run. */
  state?: State
  /** It starts by itself when the code runs. On, unless it says so. */
  autostart?: boolean
  /** The button is lit: it blinks while a start or a stop is waited for. Only of the view. */
  lit?: boolean
  /** Where its clock is, as the bar of its cycle and the beat in it, both from 1. Only of the view. */
  bar?: number
  beat?: number
}

/** The name of each beat of a cycle, the marks of the arc below. */
const NAMES = Array.from({ length: CLIP.beats }, (_, i) => String(i + 1))

/** The line before the triangle of a clip that starts by itself, in discs. */
const BAR = { x: -0.22 + 0.02 - 0.09 - 0.09 - 0.09 / 2, width: 0.09 }
/** From the left end of what is drawn to the right end, and the height of it, in discs. */
const BUTTON = { left: BAR.x, right: 0.38, half: 0.34 }

export const clip: NodeKind<Clip> = {
  params: [],
  props: ['autostart'],
  // the state is live, and whether it starts by itself is in the code: the scene takes it from the graph
  read: ({ clip: found }: NodeLive, last) =>
    found
      ? {
          autostart: last?.autostart,
          state: found.state,
          lit: (found.state !== 'queued' && found.state !== 'stopping') || blinking(),
          bar: Math.floor(found.cycle) + 1,
          beat: Math.floor((found.cycle % 1) * CLIP.beats) + 1,
        }
      : undefined,
  shapes({ state = 'off', autostart = true, lit = true, beat }, { palette, hover }) {
    // stopped while the code runs: the stop sign. A play that cannot be pressed: the code does not run
    const stopped = state === 'stopped' || state === 'stopping'
    const color =
      hover === 'button' && state !== 'off'
        ? palette.off
        : state === 'off' || !lit
          ? palette.offText
          : palette.text
    const button = stopped
      ? rectData(-0.26, -0.26, 0.52, 0.52)
      : polygonData([
          [-0.22 + 0.02, 0.34],
          [-0.22 + 0.02, -0.34],
          [0.38 + 0.02, 0],
        ])
    return [
      { key: 'button', color, layer: 1, ...button },
      // the beat of its cycle that it is at stands out, as for a transport
      ...typeMarks(
        NAMES,
        state === 'playing' ? String(beat) : '',
        palette,
        false,
        undefined,
        ARCS.beats,
      ),
      ...(autostart && !stopped
        ? [
            {
              key: 'bar',
              color,
              layer: 1,
              ...rectData(BAR.x, -BUTTON.half, BAR.width, 2 * BUTTON.half),
            },
          ]
        : []),
    ]
  },
  anchors: ({ state = 'off', autostart = true, bar, beat }) => [
    {
      param: 'autostart',
      text: autostart ? 'autoplay on' : 'autoplay off',
      x: 0,
      y: -0.6,
      slot: { side: 'left', level: -1.4 },
    },
    {
      // where it is: only told, there is nothing to set
      param: 'position',
      text: state === 'playing' && bar !== undefined ? `bar ${bar}:${beat}` : 'bar',
      ...onArc(ARCS.beats, state === 'playing' && beat ? (beat - 0.5) / CLIP.beats : 0.5),
      slot: { side: 'left', level: 1.3 },
    },
  ],
  unused: () => ['position'],
  /** What shows while the code does not run. */
  idle: { state: 'off' },
  zoneAt: (at) => (onButton(at) ? 'button' : undefined),
  cursor: (zone) => (zone === 'autostart' || zone === 'button' ? 'turn' : undefined),
  step: (_, from) => from,
  drag: (_, from) => from,
  click: (zone, from) =>
    zone === 'autostart' ? { ...from, autostart: !(from.autostart ?? true) } : undefined,
}

/** Whether a place of the face, in discs from its middle, is on the button. */
export const onButton = ({ x, y }: { x: number; y: number }) =>
  x >= BUTTON.left && x <= BUTTON.right && Math.abs(y) <= BUTTON.half
