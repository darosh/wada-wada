// A worklet: its sign, and the values of its parameters named around it.
import type { NodeLive } from '@wada-wada/graph'
import { iconOf } from './icons.ts'
import { informs } from './info.ts'
import { rounded } from './shape.ts'

/** Degrees a second that the gear turns, while playing. */
const TURN = 30

interface Worklet {
  params: { name: string; value: number }[]
}

export const worklet = informs<Worklet>({
  read: ({ params }: NodeLive) => ({
    params: Object.entries(params).map(([name, { value }]) => ({ name, value: rounded(value) })),
  }),
  moves: true,
  shapes: (_, { theme, time }) => iconOf('AudioWorkletNode', theme, -time * TURN)!,
  // left and right in turn, from the top down
  anchors: ({ params }) =>
    params.map(({ name, value }, i) => {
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
})
