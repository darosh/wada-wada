// A worklet: its sign, and the values of its parameters named around it.
import type { NodeLive } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import { KNOB } from '../config.ts'
import type { NodeKind } from './kind.ts'
import { scaleOf } from './gain.ts'
import { rounded } from './shape.ts'

/** Degrees a second that the gear turns, while playing. */
const TURN = 30

/** The value of each parameter of the processor, by name: the names are its own. */
type Worklet = Record<string, number>

/** Where the range of each parameter is kept in the values, out of the way of their names. */
const RANGES = Symbol('ranges')
type Ranges = Record<string, { min: number; max: number }>
const rangeOf = (values: Worklet, name: string) => (values as { [RANGES]?: Ranges })[RANGES]?.[name]

export const worklet: NodeKind<Worklet> = {
  named: true,
  params: [],
  props: [],
  read: ({ params }: NodeLive) => {
    const entries = Object.entries(params)
    const values: Worklet = Object.fromEntries(
      entries.map(([name, { value }]) => [name, rounded(value)]),
    )
    const ranges = Object.fromEntries(
      entries.flatMap(([name, { min, max }]) => (min === undefined ? [] : [[name, { min, max }]])),
    )
    return Object.assign(values, { [RANGES]: ranges })
  },
  moves: true,
  shapes: (_, { theme, time }) => iconOf('AudioWorkletNode', theme, -time * TURN)!,
  // left and right in turn, from the top down
  anchors: (values) =>
    Object.entries(values).map(([name, value], i) => {
      const side = i % 2 ? 'right' : 'left'
      const row = Math.floor(i / 2)
      const level = Math.min(1.3, -0.9 + 0.6 * row)
      return {
        param: name,
        text: `${name} ${value}`,
        x: side === 'left' ? -0.55 : 0.55,
        y: Math.max(-0.5, Math.min(0.5, level / 2)),
        slot: { side, level },
      }
    }),
  // the picture is only a sign: the values are taken by their names
  zoneAt: () => undefined,
  cursor: () => undefined,
  step: (param, from, pixels) => {
    if (!pixels || !(param in from)) return from
    const now = from[param]!
    const { min = -Infinity, max = Infinity } = rangeOf(from, param) ?? {}
    // a whole bar is the span of a range that has ends, and else what fits the value
    const span = max - min < 1e6 ? max - min : scaleOf(now)
    const next = rounded(Math.min(max, Math.max(min, now + (pixels * span) / KNOB.bar)))
    return { ...from, [param]: next }
  },
  drag: (_, from) => from,
}
