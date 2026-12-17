// A convolver: the channels that it takes in and those of its response, as the matrix in action.
import type { NodeLive } from '@wada-wada/graph'
import { iconOf, matrixOf, type Matrix } from './icons.ts'
import { informs } from './info.ts'

export const convolver = informs<Matrix>({
  read: ({ channels }: NodeLive) => channels,
  shapes: (values, { theme }) => iconOf('ConvolverNode', theme, 0, 6, values)!,
  anchors(values) {
    const { inputs, outputs, empty } = matrixOf(values)
    return [
      { param: 'in', text: `${inputs} in`, x: -0.65, y: 0, slot: { side: 'left', level: 0 } },
      {
        param: 'response',
        text: empty ? 'no response' : `${values.buffer} ch`,
        x: 0,
        y: 0.5,
        slot: { side: 'right', level: 0.9 },
      },
      { param: 'out', text: `${outputs} out`, x: 0.65, y: 0, slot: { side: 'right', level: -0.9 } },
    ]
  },
})
