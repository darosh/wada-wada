// A picture that only tells: nothing of it can be changed.
import type { NodeKind } from './kind.ts'

export const informs = <V extends object>(
  kind: Pick<NodeKind<V>, 'read' | 'shapes' | 'anchors' | 'moves'>,
): NodeKind<V> => ({
  ...kind,
  info: true,
  params: [],
  props: [],
  zoneAt: () => undefined,
  cursor: () => undefined,
  step: (_, from) => from,
  drag: (_, from) => from,
})
