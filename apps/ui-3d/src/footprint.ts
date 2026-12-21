// The cells that a node takes: most take one, some a row of them. A node is known by
// its anchor, which is the leftmost.
import { cellKey, fromWorld, ring, toWorld, type Hex } from './hex.ts'

const widths: Record<string, number> = { Keyboard: 2, Slider: 2 }

/** How many cells a node of this type takes. */
export const widthOf = (type: string) => widths[type] ?? 1

export const cellsOf = ({ q, r }: Hex, width: number): Hex[] =>
  Array.from({ length: width }, (_, i) => ({ q: q + i, r }))

/** The middle of what a node takes. */
export function centerOf(anchor: Hex, width: number) {
  const points = cellsOf(anchor, width).map(toWorld)
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / width,
    y: points.reduce((sum, p) => sum + p.y, 0) / width,
  }
}

/** The anchor closest to a point whose cells are all free, for a node this wide. */
export function nearestFree(
  point: { x: number; y: number },
  taken: ReadonlySet<string>,
  width = 1,
): Hex {
  // the anchor is left of the middle
  const aside = centerOf({ q: 0, r: 0 }, width).x
  const start = fromWorld(point.x - aside, point.y)
  const free = (anchor: Hex) => cellsOf(anchor, width).every((h) => !taken.has(cellKey(h)))
  const far = (anchor: Hex) => {
    const { x, y } = centerOf(anchor, width)
    return Math.hypot(x - point.x, y - point.y)
  }
  const found: Hex[] = []
  // one ring past the first with room: a cell there can be closer
  for (let k = 0, last = Infinity; k <= last; k++) {
    found.push(...ring(start, k).filter(free))
    if (found.length && last === Infinity) last = k + 1
  }
  return found.toSorted((a, b) => far(a) - far(b))[0]!
}

/**
 * The shift, in cells, closest to `wanted` that puts every member of a group on free cells.
 * Members are given with their anchor and width, `taken` is what the others cover, or each has its own.
 */
export function nearestShift(
  members: readonly { anchor: Hex; width: number; taken?: ReadonlySet<string> }[],
  wanted: Hex,
  taken: ReadonlySet<string>,
): Hex {
  const fits = (by: Hex) =>
    members.every(({ anchor, width, taken: own }) =>
      cellsOf({ q: anchor.q + by.q, r: anchor.r + by.r }, width).every(
        (h) => !(own ?? taken).has(cellKey(h)),
      ),
    )
  const far = (by: Hex) => {
    const a = toWorld(by)
    const b = toWorld(wanted)
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const found: Hex[] = []
  // one ring past the first with room, as for a single node
  for (let k = 0, last = Infinity; k <= last; k++) {
    found.push(...ring(wanted, k).filter(fits))
    if (found.length && last === Infinity) last = k + 1
  }
  return found.toSorted((a, b) => far(a) - far(b))[0]!
}
