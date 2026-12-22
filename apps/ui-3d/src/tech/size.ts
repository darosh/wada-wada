// How big a box is, in rows: a header and one row for each param. It depends on the
// names only, never on values, so that a value that changes never moves a box.
import type { GraphNode } from '@wada-wada/graph'
import { TECH } from '../config.ts'
import { typeName } from '../labels.ts'
import { kindOf } from '../nodes/index.ts'

export interface BoxSize {
  /** In rows, whole. */
  width: number
  height: number
  /** The param names, in the order they are listed. */
  rows: readonly string[]
}

const cache = new Map<string, BoxSize>()

export const clearSizes = () => cache.clear()

/** The params that a node lists: those of its type first, then those the code uses. */
export const paramNames = ({ type, params }: GraphNode): string[] => [
  ...new Set([...(kindOf(type)?.params ?? []), ...Object.keys(params)]),
]

export function sizeOf(node: GraphNode, collapsed = false): BoxSize {
  const rows = collapsed ? [] : paramNames(node)
  const key = `${node.id}|${node.type}|${rows.join(',')}|${collapsed}`
  let size = cache.get(key)
  if (size) return size
  const header = node.id.length + typeName(node.type).length + 2
  const longest = Math.max(0, ...rows.map((name) => name.length + 1 + TECH.valueChars))
  const chars = Math.max(header, longest)
  size = {
    width: Math.max(TECH.minWidth, Math.ceil(chars * TECH.charWidth)),
    height: TECH.header + rows.length,
    rows,
  }
  cache.set(key, size)
  return size
}
