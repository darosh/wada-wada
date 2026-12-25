// A Web Audio Module: the sign of a worklet with the rays of a sun, which move while it plays.
import { iconOf, raysOf } from './icons.ts'
import type { NodeKind } from './kind.ts'
import { worklet } from './worklet.ts'

/** Degrees a second that the gear turns, and that the rays turn the other way. */
const TURN = 30
/** Seconds of a breath of the rays. */
const BREATH = 2

export const wam: NodeKind = {
  ...worklet,
  shapes: (_, { theme, time }) => {
    const gear = iconOf('AudioWorkletNode', theme, -time * TURN)!
    const pulse = (1 + Math.sin((2 * Math.PI * time) / BREATH)) / 2
    const rays = raysOf(time * TURN, pulse).map((mesh, i) => ({
      key: `ray${i}`,
      color: gear[0]!.color,
      layer: 1,
      ...mesh,
    }))
    return [...gear, ...rays]
  },
}
