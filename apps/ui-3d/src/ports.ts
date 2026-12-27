// The connection points around a node: where on its rim each one sits.
import { centerOf, widthOf } from './footprint.ts'
import type { Graph, GraphEdge, GraphNode } from '@wada-wada/graph'
import type { Basis } from './basis.ts'
import { NODE, PORT, TIP } from './config.ts'
import { saysKind, TIP_BOX } from './nodes/tip.ts'
import type { Vec3 } from './line.ts'

export interface Port {
  /** `in:<n>`, `param:<name>` or `out:<n>`. */
  id: string
  /** A `param` is an input that changes a value, not one for sound. */
  kind: 'in' | 'param' | 'out'
  /** Direction from the centre, in radians. */
  angle: number
  connected: boolean
  /** Notes go through it, not sound: the port of an event node. */
  note?: boolean
  /** Of the cable of a tip: small, at the tip on its rectangle, and at what it is about. */
  tip?: 'from' | 'to'
  /** The middle of the cell it is on: of a wide node, the one at the end of its side. */
  center: Point
}

type Point = { x: number; y: number; z?: number }

/** The edges of a graph by their nodes, so that the ports of a node need no look at all the edges. */
export interface Edges {
  nodes: Map<string, GraphNode>
  incoming: Map<string, GraphEdge[]>
  outgoing: Map<string, GraphEdge[]>
}

/** The edges of a node, in the order of the graph. */
export const edgesAt = (map: Map<string, GraphEdge[]>, id: string) => map.get(id) ?? []

export function edgesIn(graph: Graph): Edges {
  const edges: Edges = {
    nodes: new Map(graph.nodes.map((n) => [n.id, n])),
    incoming: new Map(),
    outgoing: new Map(),
  }
  for (const edge of graph.edges) {
    for (const [map, id] of [
      [edges.incoming, edge.to],
      [edges.outgoing, edge.from],
    ] as const) {
      const list = map.get(id)
      if (list) list.push(edge)
      else map.set(id, [edge])
    }
  }
  return edges
}

const TURN = 2 * Math.PI

/** From the middle of a node to that of a port, which touches its rim. */
export const placeOf = (kind: Port['kind']) =>
  NODE.radius - PORT.sink + { in: PORT.ring, out: PORT.column, param: PORT.arrowLong / 2 }[kind]

/** How far from the middle of a tip its rectangle is in a direction. */
const toBox = (angle: number) =>
  Math.min(
    TIP_BOX.width / 2 / Math.abs(Math.cos(angle)),
    TIP_BOX.height / 2 / Math.abs(Math.sin(angle)),
  )

/** From the middle of a node to that of this port. */
export function placeAt({ kind, angle, tip }: Pick<Port, 'kind' | 'angle' | 'tip'>) {
  if (tip === 'from') return toBox(angle) + PORT.column * TIP.link * 0.5
  if (tip === 'to') return NODE.radius + PORT.ring * TIP.link * 0.5
  return placeOf(kind)
}

/** How far from the centre a cable ends: inside the port, so that its end is not seen. */
export const reachOf = (kind: Port['kind']) => placeOf(kind) + (kind === 'in' ? PORT.entry : 0)

export function reachAt(port: Pick<Port, 'kind' | 'angle' | 'tip'>) {
  if (!port.tip) return reachOf(port.kind)
  return placeAt(port) + (port.tip === 'to' ? PORT.entry * TIP.link : 0)
}

/** Where a cable meets a port, with the camera head on. */
export function linkEnd(port: Port): Vec3 {
  const { angle, center } = port
  const reach = reachAt(port)
  return [center.x + reach * Math.cos(angle), center.y + reach * Math.sin(angle), center.z ?? 0]
}

/** The ports that a link goes from and to. */
export const endsOf = ({ output, input, param, kind, outPort, inPort }: GraphEdge) => ({
  from: outPort ?? `out:${output}`,
  to: kind === 'tip' ? 'tip' : (inPort ?? (param ? `param:${param}` : `in:${input}`)),
})

/** The ports for notes of a plugin that takes MIDI or sends it: besides those for sound. */
export const NOTE_IN = 'in:note'
export const NOTE_OUT = 'out:note'
/** The ports of the clock: a transport gives it, and a sequence or a plugin follows one. */
export const CLOCK_IN = 'in:clock'
export const CLOCK_OUT = 'out:clock'

/** What follows a transport: a sequence, or a plugin. */
export const followsClock = (node: GraphNode) =>
  node.type === 'Clip' || node.type === 'JigNode' || node.event?.kind === 'transport'

/** Non-decreasing numbers closest to these (pool adjacent violators). */
function rising(values: number[]) {
  const runs: { sum: number; count: number }[] = []
  for (const value of values) {
    let run = { sum: value, count: 1 }
    for (let last = runs.at(-1); last && last.sum / last.count > run.sum / run.count;) {
      run = { sum: run.sum + last.sum, count: run.count + last.count }
      runs.pop()
      last = runs.at(-1)
    }
    runs.push(run)
  }
  return runs.flatMap((r) => Array.from({ length: r.count }, () => r.sum / r.count))
}

/** Angles close to these, in the same order, that are at least `PORT.apart` from each other. */
function spread(angles: number[]) {
  const count = angles.length
  if (count < 2) return angles
  const turned = angles.map((a) => (a < 0 ? a + TURN : a))
  const order = turned.map((_, i) => i).toSorted((a, b) => turned[a]! - turned[b]!)
  // start after the widest gap, so that no run of ports goes around the end
  const gap = (i: number) =>
    (turned[order[i]!]! - turned[order[(i + count - 1) % count]!]! + TURN) % TURN
  const start = order.map((_, i) => i).toSorted((a, b) => gap(b) - gap(a))[0]!
  const cycle = order.map((_, i) => order[(start + i) % count]!)
  const lifted = cycle.map((index, i) => turned[index]! + (start + i >= count ? TURN : 0))
  const apart = Math.min(PORT.apart, TURN / count)
  const even = rising(lifted.map((a, i) => a - i * apart)).map((a, i) => a + i * apart)
  const fits = even.at(-1)! - even[0]! <= TURN - apart + 1e-9
  const placed = fits ? even : lifted.map((_, i) => lifted[0]! + (i * TURN) / count)
  const result = [...angles]
  for (const [i, index] of cycle.entries()) {
    // an angle that stays is given back as it was
    if (Math.abs(placed[i]! - lifted[i]!) > 1e-9)
      result[index] = Math.atan2(Math.sin(placed[i]!), Math.cos(placed[i]!))
  }
  return result
}

/** The angles of `count` more ports, each in the middle of the widest gap left. */
export function fillGaps(angles: readonly number[], count: number): number[] {
  const taken = [...angles]
  const added: number[] = []
  for (let n = 0; n < count; n++) {
    if (!taken.length) {
      // nothing there yet: spread them evenly, from the top
      const first = Math.PI / 2
      added.push(first)
      taken.push(first)
      continue
    }
    const sorted = taken.map((a) => (a + TURN) % TURN).toSorted((a, b) => a - b)
    let best = { gap: -1, at: 0 }
    for (const [i, a] of sorted.entries()) {
      const next = i + 1 < sorted.length ? sorted[i + 1]! : sorted[0]! + TURN
      const gap = sorted.length === 1 ? TURN : next - a
      if (gap > best.gap) best = { gap, at: a + gap / 2 }
    }
    const at = Math.atan2(Math.sin(best.at), Math.cos(best.at))
    added.push(at)
    taken.push(at)
  }
  return added
}

/**
 * The direction from one node to another, as a vector of length 1 or less: that in the
 * plane, or as the camera sees it. Looking along it, what is seen would jitter.
 */
function toward(here: Point, there: Point, view?: Basis): [number, number] {
  const d: Vec3 = [there.x - here.x, there.y - here.y, (there.z ?? 0) - (here.z ?? 0)]
  const length = Math.hypot(...d)
  if (!length) return [0, 0]
  const [x, y, z] = [d[0] / length, d[1] / length, d[2] / length]
  if (!view) return [x, y]
  const [sx, sy] = [view.right, view.up].map(([a, b, c]) => x * a + y * b + z * c) as [
    number,
    number,
  ]
  const seen = Math.hypot(sx, sy)
  const t = Math.min(1, seen / PORT.flat)
  if (!seen) return [x, y]
  return [(t * sx) / seen + (1 - t) * x, (t * sy) / seen + (1 - t) * y]
}

/** Notes go into an instrument, a MIDI output, a monitor, or a keyboard or a pad. */
export const isNoteTaker = (node: GraphNode) =>
  isNoteSink(node) || node.event?.kind === 'keyboard' || node.event?.kind === 'pad'

/** A Variable slider is a number of the code: no cable goes from it. */
export const isVariable = (node: GraphNode) =>
  node.event?.kind === 'slider' && node.event.variable !== undefined

/** Notes go into it and nowhere out of it. */
export const isNoteSink = (node: GraphNode) =>
  node.event?.kind === 'instrument' ||
  node.event?.kind === 'midiOut' ||
  node.event?.kind === 'monitor'

/** How a port is drawn: small for the cable of a tip, and square for notes. */
function styleOf(node: GraphNode, id: string): Pick<Port, 'tip' | 'note'> {
  if (saysKind(node.event?.kind)) return { tip: 'from' }
  if (id === NOTE_IN || id === NOTE_OUT || id === CLOCK_IN || id === CLOCK_OUT)
    return { note: true }
  return id === 'tip' ? { tip: 'to' } : { note: !!node.event && node.event.kind !== 'slider' }
}

/** The ports of a node, with whether each takes or gives, and what is at the other end of its cables. */
type Found = Map<string, { kind: Port['kind']; peers: string[] }>

/** Whether a node has an outlet for sound that nothing is connected from yet. */
function offersOutlet(
  node: GraphNode,
  outgoing: GraphEdge[],
  centers: Map<string, Point>,
): boolean {
  // what a composite sends out leaves by a node inside it, which is in sight: its own outlet
  // is where nothing can be connected from, and is not offered
  const opened = node.members?.some((member) => centers.has(member)) ?? false
  return (
    ((node.outputs ?? 0) > 0 ||
      (!!node.event &&
        node.event.kind !== 'transport' &&
        !isNoteSink(node) &&
        !isVariable(node))) &&
    !outgoing.some((e) => endsOf(e).from !== NOTE_OUT) &&
    !opened
  )
}

/** Which ports a node has: those that cables arrive at or leave from, and those that it has whether or not one is connected. */
function portsHeld(node: GraphNode, edges: Edges, centers: Map<string, Point>): Found {
  const found: Found = new Map()
  const add = (id: string, kind: Port['kind'], peer?: string) => {
    const port = found.get(id) ?? { kind, peers: [] }
    if (peer !== undefined) port.peers.push(peer)
    found.set(id, port)
  }
  const incoming = edgesAt(edges.incoming, node.id).filter((e) => centers.has(e.from))
  const outgoing = edgesAt(edges.outgoing, node.id).filter((e) => centers.has(e.to))
  for (const e of incoming) if (!e.param) add(endsOf(e).to, 'in', e.from)
  // notes go into an instrument and come out of a keyboard or a sequence
  const takesNotes = isNoteTaker(node)
  // the cables of tips and of notes come in at a point of their own, not at the input for sound
  const fed = [...found.keys()].some((id) => id !== 'tip' && id !== NOTE_IN && id !== CLOCK_IN)
  if (((node.inputs ?? 0) > 0 || takesNotes) && !fed) add('in:0', 'in')
  for (const e of incoming) if (e.param) add(endsOf(e).to, 'param', e.from)
  for (const e of outgoing) add(endsOf(e).from, 'out', e.to)
  // a plugin that takes MIDI, or sends it, has a port for notes whether or not one is connected
  if (node.midi?.in && !found.has(NOTE_IN)) add(NOTE_IN, 'in')
  if (node.midi?.out && !found.has(NOTE_OUT)) add(NOTE_OUT, 'out')
  addClockPorts(node, found, add)
  if (offersOutlet(node, outgoing, centers)) add('out:0', 'out')
  return found
}

/** A transport gives its clock, and what can follow one takes it, whether or not a cable is there. */
function addClockPorts(
  node: GraphNode,
  found: Found,
  add: (id: string, kind: Port['kind']) => void,
) {
  if (node.event?.kind === 'transport' && !found.has(CLOCK_OUT)) add(CLOCK_OUT, 'out')
  if (followsClock(node) && !found.has(CLOCK_IN)) add(CLOCK_IN, 'in')
}

function portsFor(
  node: GraphNode,
  edges: Edges,
  centers: Map<string, Point>,
  view?: Basis,
): Omit<Port, 'center'>[] {
  const found = portsHeld(node, edges, centers)
  const here = centers.get(node.id)!
  return [...found].map(([id, { kind, peers }]) => {
    let x = 0
    let y = 0
    for (const peer of peers) {
      const [dx, dy] = toward(here, centers.get(peer)!, view)
      x += dx
      y += dy
    }
    const angle = Math.hypot(x, y) > 1e-6 ? Math.atan2(y, x) : kind === 'out' ? 0 : Math.PI
    return { id, kind, angle, connected: peers.length > 0, ...styleOf(node, id) }
  })
}

/**
 * The ports of each node, given where the nodes are. With a `view` the angles are as
 * seen by that camera, and without one in the plane. With `only`, the ports of these
 * nodes and no others, which is all that a move of their neighbours changes.
 */
export function portsOf(
  graph: Graph,
  centers: Map<string, Point>,
  view?: Basis,
  /** Parameters that nothing is connected to yet, to show as inputs, by node. */
  offers: ReadonlyMap<string, readonly string[]> = new Map(),
  only?: Iterable<string>,
  edges: Edges = edgesIn(graph),
): Map<string, Port[]> {
  const nodes =
    only === undefined ? graph.nodes : [...only].flatMap((id) => edges.nodes.get(id) ?? [])
  return new Map(
    nodes
      .filter((n) => centers.has(n.id))
      .map((node) => {
        const ports = portsFor(node, edges, centers, view)
        const angles = spread(ports.map((p) => p.angle))
        // the parameters on offer go into the gaps, and the others stay where they are
        const extra = (offers.get(node.id) ?? []).filter(
          (name) => !ports.some((p) => p.id === `param:${name}`),
        )
        const filled = fillGaps(angles, extra.length)
        for (const [i, name] of extra.entries()) {
          ports.push({ id: `param:${name}`, kind: 'param', angle: 0, connected: false })
          angles.push(filled[i]!)
        }
        const middle = centers.get(node.id)!
        // from the middle of a wide node to that of its first and last cell
        const half = centerOf({ q: 0, r: 0 }, widthOf(node.type)).x
        const on = (angle: number) =>
          half ? { ...middle, x: middle.x + (Math.cos(angle) < 0 ? -half : half) } : middle
        return [
          node.id,
          ports.map((port, i) => ({ ...port, angle: angles[i]!, center: on(angles[i]!) })),
        ]
      }),
  )
}
