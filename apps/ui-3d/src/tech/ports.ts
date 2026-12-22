// The connection points of a box, in rows from its top left, y down. A param has its point
// on the left, on the row of the param. Sound comes in on the left and goes out on the right,
// in the header; the points after the first are along the top and the bottom.
import type { GraphNode } from '@wada-wada/graph'
import { TECH } from '../config.ts'
import { edgesAt, endsOf, type Edges } from '../ports.ts'
import type { BoxSize } from './size.ts'

export interface TechPort {
  /** As in the hex scene: `in:<n>`, `param:<name>` or `out:<n>`. */
  id: string
  kind: 'in' | 'param' | 'out'
  side: 'left' | 'right' | 'top' | 'bottom'
  x: number
  y: number
  connected: boolean
}

/** Spread along a side of `length` rows: the `index`th of `count` points. */
const along = (index: number, count: number, length: number) => ((index + 1) * length) / (count + 1)

/**
 * The ports to draw: those with a link, or all that can be connected while `connecting`.
 */
export function techPortsOf(
  node: GraphNode,
  size: BoxSize,
  edges: Edges,
  connecting = false,
): TechPort[] {
  const linked = new Set<string>()
  for (const e of edgesAt(edges.incoming, node.id)) linked.add(endsOf(e).to)
  for (const e of edgesAt(edges.outgoing, node.id)) linked.add(endsOf(e).from)
  const ids = new Map<string, TechPort['kind']>()
  for (const id of linked)
    ids.set(id, id.startsWith('param:') ? 'param' : id.startsWith('out') ? 'out' : 'in')
  if (connecting) {
    for (let i = 0; i < (node.inputs ?? 0); i++) ids.set(`in:${i}`, 'in')
    for (let i = 0; i < (node.outputs ?? 0); i++) ids.set(`out:${i}`, 'out')
    for (const name of size.rows) ids.set(`param:${name}`, 'param')
  }
  const count = (kind: TechPort['kind']) =>
    Math.max(
      1,
      ...[...ids].filter(([, k]) => k === kind).map(([id]) => Number(id.split(':')[1]) + 1 || 1),
    )
  const header = TECH.header / 2
  return [...ids].map(([id, kind]) => {
    const connected = linked.has(id)
    if (kind === 'param') {
      const row = size.rows.indexOf(id.slice('param:'.length))
      return {
        id,
        kind,
        side: 'left',
        x: 0,
        y: row < 0 ? header : TECH.header + row + 0.5,
        connected,
      }
    }
    const index = Number(id.split(':')[1]) || 0
    if (index === 0) {
      return kind === 'in'
        ? { id, kind, side: 'left', x: 0, y: header, connected }
        : { id, kind, side: 'right', x: size.width, y: header, connected }
    }
    return kind === 'in'
      ? { id, kind, side: 'top', x: along(index - 1, count('in') - 1, size.width), y: 0, connected }
      : {
          id,
          kind,
          side: 'bottom',
          x: along(index - 1, count('out') - 1, size.width),
          y: size.height,
          connected,
        }
  })
}
