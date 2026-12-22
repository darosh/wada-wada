// How big a box is, in rows: a header and one row for each param. It depends on the
// names only, never on values, so that a value that changes never moves a box.
import type { GraphNode } from '@wada-wada/graph'
import { TECH } from '../config.ts'
import { typeName } from '../labels.ts'
import { kindOf } from '../nodes/index.ts'
import { spaced } from '../view-tags.ts'

export interface BoxSize {
  /** In rows, whole. */
  width: number
  height: number
  /** The param names, in the order they are listed. */
  rows: readonly string[]
}

const cache = new Map<string, BoxSize>()

export const clearSizes = () => cache.clear()

/** From the top of a box to the middle of its header, and to the middle of the line of a param. */
export const headerY = TECH.pad + TECH.header / 2
export const rowY = (index: number) => TECH.pad + TECH.header + TECH.separator + index + 0.5

/** The params that a node lists: those of its type first, then those the code uses. */
export const paramNames = ({ type, params }: GraphNode): string[] => [
  ...new Set([...(kindOf(type)?.params ?? []), ...Object.keys(params)]),
]

// a text at each end, with room between them and half a row before the first and after the last
const line = (left: number, right: number) =>
  (left + right) * TECH.charWidth + TECH.between + 2 * TECH.pad

export function sizeOf(node: GraphNode, collapsed = false): BoxSize {
  const rows = collapsed ? [] : paramNames(node)
  const key = `${node.id}|${node.type}|${rows.join(',')}|${collapsed}`
  let size = cache.get(key)
  if (size) return size
  const header = line(spaced(node.id).length, typeName(node.type).length)
  const longest = Math.max(0, ...rows.map((name) => line(name.length, TECH.valueChars)))
  size = {
    width: Math.ceil(Math.max(header, longest)),
    height: 2 * TECH.pad + TECH.header + (rows.length ? TECH.separator + rows.length : 0),
    rows,
  }
  cache.set(key, size)
  return size
}
