// How big a box is, in rows: a header and one row for each param. It depends on the
// names only, never on values, so that a value that changes never moves a box.
import type { GraphNode } from '@wada-wada/graph'
import { TECH } from '../config.ts'
import { typeName } from '../labels.ts'
import { kindOf } from '../nodes/index.ts'
import { saysText } from '../nodes/tip.ts'
import { spaced } from '../view-tags.ts'

export interface BoxSize {
  /** In rows, whole. */
  width: number
  height: number
  /** The param names, in the order they are listed. */
  rows: readonly string[]
  /** Lines for the text of a tip or an info, where the others have params. */
  text: number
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

/** What a tip or an info says, as the box shows it: an info that has said nothing shows an ellipsis. */
export const saidOf = ({ type, event }: GraphNode): string | undefined =>
  !saysText(type) || (event?.kind !== 'tip' && event?.kind !== 'info')
    ? undefined
    : event.text || (event.kind === 'info' ? '…' : '')

/**
 * A text in lines of at most `chars` letters, words kept whole where they fit and broken where
 * they do not, and at most `rows` of them: what does not fit ends the last one with an ellipsis.
 */
export function textLines(text: string, chars: number, rows: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word
      if (joined.length <= chars) {
        line = joined
        continue
      }
      if (line) lines.push(line)
      let rest = word
      while (rest.length > chars) {
        lines.push(rest.slice(0, chars))
        rest = rest.slice(chars)
      }
      line = rest
    }
    if (line || paragraph.trim()) lines.push(line)
  }
  if (lines.length <= rows) return lines
  const kept = lines.slice(0, rows)
  const last = kept[rows - 1]!
  kept[rows - 1] = `${last.slice(0, chars - 1).trimEnd()}…`
  return kept
}

export function sizeOf(node: GraphNode, collapsed = false): BoxSize {
  const rows = collapsed ? [] : paramNames(node)
  const text = collapsed || !saysText(node.type) ? 0 : TECH.textRows
  const key = `${node.id}|${node.type}|${rows.join(',')}|${collapsed}`
  let size = cache.get(key)
  if (size) return size
  const header = line(spaced(node.id).length, typeName(node.type).length)
  const longest = Math.max(0, ...rows.map((name) => line(name.length, TECH.valueChars)))
  const wide = text ? TECH.textChars * TECH.charWidth + 2 * TECH.pad : 0
  const lines = text || rows.length
  size = {
    width: Math.ceil(Math.max(header, longest, wide)),
    height: 2 * TECH.pad + TECH.header + (lines ? TECH.separator + lines : 0),
    rows,
    text,
  }
  cache.set(key, size)
  return size
}
