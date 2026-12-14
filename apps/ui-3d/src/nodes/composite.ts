// A class of the code that extends a node, such as `class Tremolo extends GainNode`: the
// parameters that it shows are those of a worklet, and its sign is a hub with a circle for
// each node that it is made of.
import type { NodeLive } from '@wada-wada/graph'
import { hubOf } from './icons.ts'
import type { NodeKind } from './kind.ts'
import { worklet } from './worklet.ts'

/** Degrees a second that the hub turns, while playing. */
const TURN = 30

/** How many nodes it is made of, kept in its values out of the way of the names of its parameters. */
export const MEMBERS = Symbol('members')
type Composite = Record<string, number> & { [MEMBERS]?: number }

export const composite: NodeKind<Composite> = {
  ...worklet,
  read: (live: NodeLive, last?: Composite) => {
    const values: Composite = worklet.read(live, last)!
    values[MEMBERS] = last?.[MEMBERS]
    return values
  },
  shapes: (values, { palette, time }) => hubOf(values[MEMBERS] ?? 0, palette, -time * TURN),
}
