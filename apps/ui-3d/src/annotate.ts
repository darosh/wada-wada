// Where the names of values go around a node, on screen, in pixels.
import { LEGEND } from './config.ts'
import type { Slot } from './nodes/kind.ts'

type Point = { x: number; y: number }

export interface Annotation {
  /** The value that it names. */
  param: string
  text: string
  /** The dot on the control. */
  from: Point
  /** Where the leader line turns level. */
  elbow: Point
  /** Where the level line, with the text above it, ends. */
  end: Point
  /** Which column it is in. */
  align: 'left' | 'right'
  /** It cannot be changed, and `text` says so. */
  disabled: boolean
}

interface Named extends Point {
  param: string
  text: string
  disabled: boolean
  slot: Slot
  flat?: boolean
}

/**
 * Each name goes to its slot, which depends on the node alone: neither on where its dot
 * is nor on the other names. `radius` is that of the disc on screen. The result is in
 * the order of the anchors.
 */
export function annotate(
  anchors: Named[],
  center: Point,
  radius: number,
  /** How far a wide node reaches past its middle cell, in discs. */
  half = 0,
): Annotation[] {
  const slope = Math.tan((LEGEND.angle * Math.PI) / 180)
  const placed = new Map<Named, Annotation>()
  for (const align of ['left', 'right'] as const) {
    const way = align === 'left' ? -1 : 1
    const column = center.x + way * (LEGEND.column + half) * radius
    let above = -Infinity
    for (const anchor of anchors
      .filter((a) => a.slot.side === align)
      .toSorted((a, b) => a.slot.level - b.slot.level)) {
      const { param, x, y, disabled, slot, flat } = anchor
      const level = Math.max(center.y + slot.level * radius, above + LEGEND.apart)
      above = level
      // from the dot at the least angle, and steeper rather than past the column
      const reach = x + (way * Math.abs(level - y)) / slope
      const turn = flat ? column : way > 0 ? Math.min(column, reach) : Math.max(column, reach)
      placed.set(anchor, {
        param,
        text: anchor.text,
        disabled,
        from: { x, y },
        elbow: { x: turn, y: level },
        end: { x: column + way * LEGEND.line, y: level },
        align,
      })
    }
  }
  return anchors.map((a) => placed.get(a)!)
}

/** An input on offer, with where its arrow is on screen. */
export interface Offer extends Point {
  param: string
  text: string
}

/**
 * Names for inputs that nothing is connected to: each on the side of its arrow, at the
 * free level closest to it, between the names that are there already (`taken`), and
 * with the same leader lines.
 */
export function annotateOffers(
  offers: Offer[],
  center: Point,
  radius: number,
  taken: readonly Annotation[] = [],
  half = 0,
): Annotation[] {
  const slope = Math.tan((LEGEND.angle * Math.PI) / 180)
  const used = { left: [] as number[], right: [] as number[] }
  for (const a of taken) used[a.align].push(a.end.y)
  const result: Annotation[] = []
  for (const offer of offers.toSorted((a, b) => a.y - b.y)) {
    const align = offer.x >= center.x ? 'right' : 'left'
    const way = align === 'left' ? -1 : 1
    const column = center.x + way * (LEGEND.column + half) * radius
    // levels a step apart, around the node, the closest to the arrow that is free first
    const levels = Array.from({ length: 41 }, (_, i) => center.y + (i - 20) * LEGEND.apart)
    const level =
      levels
        .filter((l) => used[align].every((u) => Math.abs(l - u) >= LEGEND.apart))
        .toSorted((a, b) => Math.abs(a - offer.y) - Math.abs(b - offer.y))[0] ?? offer.y
    used[align].push(level)
    const reach = offer.x + (way * Math.abs(level - offer.y)) / slope
    const turn = way > 0 ? Math.min(column, reach) : Math.max(column, reach)
    result.push({
      param: offer.param,
      text: offer.text,
      disabled: false,
      from: { x: offer.x, y: offer.y },
      elbow: { x: turn, y: level },
      end: { x: column + way * LEGEND.line, y: level },
      align,
    })
  }
  return result
}
