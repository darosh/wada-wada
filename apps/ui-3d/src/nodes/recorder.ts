// A recorder of the code (`recorder` of the runtime): its sign is a circle, an outline while no take is on and a full one while one is.
// A click on it starts a take, or ends the ones that are on. What the takes are is of the run, and no part of the code.
import type { NodeLive, RecorderInfo } from '@wada-wada/graph'
import { ICON } from '../config.ts'
import { polygonData, type Point } from '../solid.ts'
import { iconOf } from './icons.ts'
import type { NodeKind } from './kind.ts'
import type { Shape } from './shape.ts'

type Values = RecorderInfo & { recording: boolean }

/** The radius of the full circle: the outline's inner edge. */
const DISC = 0.4 - ICON.stroke
const SEGMENTS = 32
const disc = polygonData(
  Array.from({ length: SEGMENTS }, (_, i): Point => {
    const angle = (i * 2 * Math.PI) / SEGMENTS
    return [DISC * Math.cos(angle), DISC * Math.sin(angle)]
  }),
)

function anchors({ open, recording }: Values) {
  return [
    {
      param: 'record',
      text: recording ? 'recording' : 'record',
      x: 0,
      y: 0.75,
      slot: { side: 'right', level: 0 },
    },
    {
      param: 'takes',
      text: open.length ? open.join(', ') : 'no take',
      x: 0,
      y: -0.75,
      slot: { side: 'left', level: 0 },
    },
  ] as const
}

/** The sign takes a press as the button that starts and stops the takes. */
const onSign = ({ x, y }: { x: number; y: number }) => Math.abs(x) <= 0.45 && Math.abs(y) <= 0.45

export const recorder: NodeKind<Values> = {
  params: [],
  props: [],
  live: ['recording'],
  read: ({ recorder: found }: NodeLive) => found && { ...found, recording: found.open.length > 0 },
  shapes: (values, { theme }) => {
    const ring = iconOf('Recorder', theme)!
    if (!values.recording) return ring
    const on: Shape = { key: 'on', color: theme.palette('Recorder').text, layer: 1, ...disc }
    return [...ring, on]
  },
  anchors: (values) => [...anchors(values)],
  unused: () => ['takes'],
  zoneAt: (at) => (onSign(at) ? 'button' : undefined),
  cursor: (zone) => (zone === 'button' ? 'play' : undefined),
  step: (_, from) => from,
  drag: (_, from) => from,
  click: (zone, from) => (zone === 'button' ? { ...from, recording: !from.recording } : undefined),
}
