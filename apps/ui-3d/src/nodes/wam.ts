// A Web Audio Module: a sun, whose rays turn and breathe while it plays.
import { sunOf } from './icons.ts'
import type { NodeKind } from './kind.ts'
import { worklet } from './worklet.ts'

/** Degrees a second that the rays turn. */
const TURN = 30
/** Seconds of a breath of the rays. */
const BREATH = 2

export const wam: NodeKind = {
  ...worklet,
  shapes: (_, { palette, time }) => {
    const pulse = (1 + Math.sin((2 * Math.PI * time) / BREATH)) / 2
    return sunOf(-time * TURN, pulse).map((mesh, i) => ({
      key: `icon${i}`,
      color: palette.text,
      layer: 1,
      ...mesh,
    }))
  },
}
