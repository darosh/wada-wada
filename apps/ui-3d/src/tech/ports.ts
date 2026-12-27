// The connection points of a box, in rows from its top left, y down. A param has its point
// on the left, on the row of the param. Sound has the sides of the header, and the whole of
// the top and the bottom, and takes the place that is nearest to what it is linked to.
import type { GraphNode } from '@wada-wada/graph'
import { PORT, TECH, TIP } from '../config.ts'
import { saysKind } from '../nodes/tip.ts'
import {
  edgesAt,
  endsOf,
  isNoteSink,
  isNoteTaker,
  isVariable,
  NOTE_IN,
  NOTE_OUT,
  type Edges,
} from '../ports.ts'
import type { Placed } from './layout.ts'
import { headerY, rowY, type BoxSize } from './size.ts'

export type Side = 'left' | 'right' | 'top' | 'bottom'

export interface TechPort {
  /** As in the hex scene: `in:<n>`, `param:<name>` or `out:<n>`. */
  id: string
  kind: 'in' | 'param' | 'out'
  side: Side
  /** On the edge of the box, in rows from its top left. */
  x: number
  y: number
  connected: boolean
  /** Notes go through it, not sound: a diamond. */
  note?: boolean
  /** The cable of a tip: half the size, at the tip and at what it is about. */
  tip?: 'from' | 'to'
}

/** Where the boxes are, to put a port on the side of the box that its link goes to. */
export interface Around {
  own: Placed
  of: (id: string) => Placed | undefined
}

/** Which way a side faces, y up as in the world. */
export const normalOf = (side: Side): [number, number] =>
  ({ left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] })[side] as [number, number]

/** From the edge of a box to the middle of a port that touches it from outside, in world units. */
export const outsideOf = ({ kind, tip }: Pick<TechPort, 'kind' | 'tip'>) =>
  ({ in: PORT.ring, out: PORT.column, param: PORT.arrowLong / 2 }[kind] - PORT.sink) *
  (tip ? TIP.link : 1)

const middle = (b: Placed) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** The ports of the sound, which choose their side: the nearest place to the peers, else by default. */
function placeSound(
  wanted: { id: string; kind: 'in' | 'out'; peer?: { x: number; y: number } }[],
  size: BoxSize,
): Map<string, { side: Side; x: number; y: number }> {
  const taken = new Set<Side>()
  const found = new Map<string, { side: Side; x: number; y: number }>()
  const [low, high] = [TECH.corner, size.width - TECH.corner]
  for (const { id, kind, peer } of wanted) {
    const own = kind === 'in' ? 'left' : 'right'
    const spare = kind === 'in' ? 'top' : 'bottom'
    const candidates: { side: Side; x: number; y: number; cost: number }[] = []
    if (peer) {
      const x = Math.min(high, Math.max(low, peer.x))
      for (const c of [
        { side: 'left', x: 0, y: headerY },
        { side: 'right', x: size.width, y: headerY },
        { side: 'top', x, y: 0 },
        { side: 'bottom', x, y: size.height },
      ] as const)
        candidates.push({
          ...c,
          // a little for the side that the kind would have by itself
          cost: Math.hypot(c.x - peer.x, c.y - peer.y) - (c.side === own ? 0.01 : 0),
        })
    }
    candidates.sort((a, b) => a.cost - b.cost)
    const open = (side: Side) => !(side === 'left' || side === 'right') || !taken.has(side)
    let choice = candidates.find((c) => open(c.side))
    if (!choice) {
      // nothing to go by: its own side of the header, or else along the top or the bottom
      const side = taken.has(own) ? spare : own
      choice = {
        side,
        x: side === 'left' ? 0 : side === 'right' ? size.width : size.width / 2,
        y: side === 'top' ? 0 : side === 'bottom' ? size.height : headerY,
        cost: 0,
      }
    }
    taken.add(choice.side)
    found.set(id, choice)
  }
  // along a side the points are at least a row and a bit apart
  for (const side of ['top', 'bottom'] as const) {
    const on = [...found].filter(([, p]) => p.side === side).toSorted(([, a], [, b]) => a.x - b.x)
    let at = low - TECH.portGap
    for (const [, p] of on) at = p.x = Math.max(p.x, at + TECH.portGap)
    const over = (on.at(-1)?.[1].x ?? 0) - high
    if (over > 0) for (const [, p] of on) p.x = Math.max(low, p.x - over)
  }
  return found
}

/** Every port that a cable could start or end at: the outputs only, or the inputs and params too. */
function possible(node: GraphNode, size: BoxSize, inputs: boolean) {
  const found = new Map<string, TechPort['kind']>()
  // as in the honeycomb: notes come out of what has events, and into what takes them
  const ins = node.inputs || (isNoteTaker(node) ? 1 : 0)
  const outs = node.outputs || (node.event && !isNoteSink(node) && !isVariable(node) ? 1 : 0)
  for (let i = 0; i < outs; i++) found.set(`out:${i}`, 'out')
  // a plugin that sends MIDI, or takes it, has a port for notes too
  if (node.midi?.out) found.set(NOTE_OUT, 'out')
  if (!inputs) return found
  for (let i = 0; i < ins; i++) found.set(`in:${i}`, 'in')
  if (node.midi?.in) found.set(NOTE_IN, 'in')
  for (const name of size.rows) found.set(`param:${name}`, 'param')
  return found
}

/** The ports to draw: those with a link, or all that can be connected while `connecting`. */
export function techPortsOf(
  node: GraphNode,
  size: BoxSize,
  edges: Edges,
  connecting = false,
  around?: Around,
  /** The outputs are drawn too, though nothing is linked to them: the pointer is near. */
  outputs = false,
): TechPort[] {
  const linked = new Set<string>()
  const peers = new Map<string, string[]>()
  const peer = (port: string, id: string) => peers.set(port, [...(peers.get(port) ?? []), id])
  for (const e of edgesAt(edges.incoming, node.id)) {
    linked.add(endsOf(e).to)
    peer(endsOf(e).to, e.from)
  }
  for (const e of edgesAt(edges.outgoing, node.id)) {
    linked.add(endsOf(e).from)
    peer(endsOf(e).from, e.to)
  }
  const ids = new Map<string, TechPort['kind']>()
  for (const id of linked)
    ids.set(id, id.startsWith('param:') ? 'param' : id.startsWith('out') ? 'out' : 'in')
  if (connecting || outputs)
    for (const [id, kind] of possible(node, size, connecting)) ids.set(id, kind)
  const note = !!node.event && node.event.kind !== 'slider'
  // where the peers are, from the top left of this box
  const away = (list: string[] | undefined) => {
    const boxes = (list ?? []).flatMap((id) => around?.of(id) ?? [])
    if (!around || !boxes.length) return
    let [x, y] = [0, 0]
    for (const box of boxes) {
      x += middle(box).x
      y += middle(box).y
    }
    return { x: x / boxes.length - around.own.x, y: y / boxes.length - around.own.y }
  }
  const sound = [...ids]
    .filter(([, kind]) => kind !== 'param')
    .map(([id, kind]) => ({ id, kind: kind as 'in' | 'out', peer: away(peers.get(id)) }))
    // the ones with a link that is far go first: they have the most to lose
    .toSorted((a, b) => Number(!!b.peer) - Number(!!a.peer) || a.id.localeCompare(b.id))
  const placed = placeSound(sound, size)
  return [...ids].map(([id, kind]): TechPort => {
    const connected = linked.has(id)
    if (kind === 'param') {
      const row = size.rows.indexOf(id.slice('param:'.length))
      return { id, kind, side: 'left', x: 0, y: row < 0 ? headerY : rowY(row), connected }
    }
    const tip =
      saysKind(node.event?.kind) && kind === 'out' ? 'from' : id === 'tip' ? 'to' : undefined
    return {
      id,
      kind,
      connected,
      note: (note || id === NOTE_IN || id === NOTE_OUT) && !tip,
      tip,
      ...placed.get(id)!,
    }
  })
}
