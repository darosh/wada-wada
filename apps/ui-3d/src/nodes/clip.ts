// A clip: a button to start it, and to stop it while it plays.
import type { NodeLive } from '@wada-wada/graph'
import { polygonData, rectData } from '../solid.ts'
import { informs } from './info.ts'

type State = 'off' | 'stopped' | 'queued' | 'playing' | 'stopping'

interface Clip {
  state: State
}

export const clip = {
  ...informs<Clip>({
    read: ({ clip: found }: NodeLive) => (found ? { state: found.state } : undefined),
    shapes({ state }, { palette }) {
      const running = state === 'playing' || state === 'queued'
      const mesh = running
        ? rectData(-0.26, -0.26, 0.52, 0.52)
        : polygonData([
            [-0.22, 0.34],
            [-0.22, -0.34],
            [0.38, 0],
          ])
      return [
        {
          key: 'button',
          // a play that cannot be pressed: the code does not run
          color: state === 'off' ? palette.offText : palette.text,
          layer: 1,
          ...mesh,
        },
      ]
    },
    anchors: () => [],
  }),
  /** What shows while the code does not run. */
  idle: { state: 'off' } as Clip,
}

/** Whether a place of the face, in discs from its middle, is on the button. */
export const onButton = ({ x, y }: { x: number; y: number }) =>
  x >= -0.26 && x <= 0.38 && Math.abs(y) <= 0.34
