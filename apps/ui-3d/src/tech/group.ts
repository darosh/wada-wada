// The outline around the boxes of a group: the shape that the boxes make, each grown by some
// rows, as the sides of that shape in rows.
import type { Placed } from './layout.ts'

/** From one point to another, `x1 y1 x2 y2`, along an axis. */
export type Segment = [number, number, number, number]

export function outlineOf(boxes: readonly Placed[], pad: number): Segment[] {
  if (!boxes.length) return []
  const grown = boxes.map((b) => ({
    x1: b.x - pad,
    y1: b.y - pad,
    x2: b.x + b.width + pad,
    y2: b.y + b.height + pad,
  }))
  const xs = [...new Set(grown.flatMap((b) => [b.x1, b.x2]))].toSorted((a, b) => a - b)
  const ys = [...new Set(grown.flatMap((b) => [b.y1, b.y2]))].toSorted((a, b) => a - b)
  // the cells between neighbouring lines of the boxes, filled where a box covers them
  const filled = (i: number, j: number) =>
    i >= 0 &&
    j >= 0 &&
    i < xs.length - 1 &&
    j < ys.length - 1 &&
    grown.some((b) => b.x1 <= xs[i]! && xs[i + 1]! <= b.x2 && b.y1 <= ys[j]! && ys[j + 1]! <= b.y2)
  const sides: Segment[] = []
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < ys.length - 1; j++) {
      if (!filled(i, j)) continue
      const [x1, x2, y1, y2] = [xs[i]!, xs[i + 1]!, ys[j]!, ys[j + 1]!]
      if (!filled(i, j - 1)) sides.push([x1, y1, x2, y1])
      if (!filled(i, j + 1)) sides.push([x1, y2, x2, y2])
      if (!filled(i - 1, j)) sides.push([x1, y1, x1, y2])
      if (!filled(i + 1, j)) sides.push([x2, y1, x2, y2])
    }
  return joined(sides)
}

/** Sides that run on from each other along one line are one. */
function joined(sides: Segment[]) {
  const result: Segment[] = []
  const lines = new Map<string, Segment[]>()
  for (const side of sides) {
    const horizontal = side[1] === side[3]
    const key = horizontal ? `h${side[1]}` : `v${side[0]}`
    lines.set(key, [...(lines.get(key) ?? []), side])
  }
  for (const [key, list] of lines) {
    const horizontal = key.startsWith('h')
    const at = (s: Segment) => (horizontal ? [s[0], s[2]] : [s[1], s[3]])
    const ordered = list.toSorted((a, b) => at(a)[0]! - at(b)[0]!)
    let [from, to] = at(ordered[0]!)
    const flush = () =>
      result.push(
        horizontal
          ? [from!, ordered[0]![1], to!, ordered[0]![1]]
          : [ordered[0]![0], from!, ordered[0]![0], to!],
      )
    for (const side of ordered.slice(1)) {
      const [a, b] = at(side)
      if (a === to) to = b
      else {
        flush()
        ;[from, to] = [a, b]
      }
    }
    flush()
  }
  return result
}
