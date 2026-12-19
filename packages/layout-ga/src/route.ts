// A link that goes round nodes as the app draws it: through empty cells only. Only used when
// the weight of the detour is not 0, as it costs more than a straight line.
import { cellOf, DIRECTIONS, keyOf, type Cell } from './hex.ts'

/**
 * The shortest way from one cell to another over cells that are not in `taken`, those of the
 * two ends apart, in the box `bounds` (axial, with room round the nodes). Undefined when shut in.
 */
export function route(
  from: Cell,
  to: Cell,
  taken: ReadonlyMap<number, number>,
  ends: ReadonlySet<number>,
  bounds: { q: readonly [number, number]; r: readonly [number, number] },
): Cell[] | undefined {
  const start = keyOf(from.q, from.r)
  const goal = keyOf(to.q, to.r)
  const before = new Map<number, number>([[start, start]])
  const queue = [start]
  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!
    if (key === goal) break
    const { q, r } = cellOf(key)
    for (const [dq, dr] of DIRECTIONS) {
      const [nq, nr] = [q + dq, r + dr]
      if (nq < bounds.q[0] || nq > bounds.q[1] || nr < bounds.r[0] || nr > bounds.r[1]) continue
      const next = keyOf(nq, nr)
      if (before.has(next) || (taken.has(next) && !ends.has(next))) continue
      before.set(next, key)
      queue.push(next)
    }
  }
  if (!before.has(goal)) return undefined
  const path: Cell[] = []
  for (let key = goal; ; key = before.get(key)!) {
    path.push(cellOf(key))
    if (key === start) break
  }
  return path.toReversed()
}
