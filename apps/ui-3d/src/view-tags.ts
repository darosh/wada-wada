// The names and types written along the edges of the cells of the nodes.

import { BALL, TAG } from './config.ts'
import { labelOf, typeName } from './labels.ts'

export type Corner = { x: number; y: number }

/** A text along an edge of a cell. */
export type Tag = { text: string; from: Corner; to: Corner; trim?: 'start'; below?: boolean }

/** What is written along the two lower edges of a cell, as far as the edges are long enough. */
export function edgeTags(
  node: { id: string; type: string },
  name: unknown,
  type: unknown,
  first: { left: Corner; bottom: Corner },
  last: { bottom: Corner; right: Corner },
) {
  const list: Tag[] = []
  // the name along the lower left edge of the first cell, the type along the lower right
  // edge of the last: they are the same cell for a node of one
  const edges = [
    // the end of a path says more than its start: that is what stays
    {
      text: name ? spaced(node.id) : '',
      from: first.left,
      to: first.bottom,
      short: undefined,
      trim: 'start' as const,
    },
    {
      text: type ? typeName(node.type) : '',
      from: last.bottom,
      to: last.right,
      short: labelOf(node.type),
      trim: undefined,
    },
  ]
  for (const { text, from, to, short, trim } of edges) {
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    // the same for every node, so that nothing appears when one is selected: there is room
    // for the ring of a selected one
    if (!text || length < clear) continue
    if (short === undefined || length >= TAG.abbreviate) {
      list.push({ text, from, to, trim })
      continue
    }
    // an abbreviation is shown whole, or not at all
    if (short.length * TAG.font * TAG.glyph <= length - 2 * TAG.font)
      list.push({ text: short, from, to })
  }
  return list
}

/** Names are paths, which are easier to read with room around the slashes. */
export const spaced = (id: string) => id.replaceAll('/', ' / ')

/**
 * The shortest edge, in pixels, that leaves room between the outline of a node and the
 * edge of its cell for a line of text: the gap is a part of the edge in length.
 */
const clear = (TAG.lift + TAG.font) / (Math.sqrt(3) / 2 - BALL.radius)
