// Where each node goes: groups of linked nodes in rings around a destination.
import { LAYOUT } from './config.ts'
import type { Graph } from '@wada-wada/graph'
import { cellsOf, centerOf, nearestFree, widthOf } from './footprint.ts'
import { cellKey, distance, ring, toWorld, type Hex } from './hex.ts'

const origin: Hex = { q: 0, r: 0 }

/** Types of node that only carry a value on, and so are chained in the way of the signal. */
const PLUMBING = new Set(['ConstantSourceNode', 'GainNode'])

/** Nodes around one centre, nearest first. */
interface Group {
  destination: boolean
  members: string[]
  /** The neighbour one step towards the centre. The centre has none. */
  parents: Map<string, string>
}

/** The neighbours of each node, whichever way the links go. */
function neighbours(graph: Graph) {
  const found = new Map(graph.nodes.map((n) => [n.id, new Set<string>()]))
  for (const { from, to } of graph.edges) {
    if (from === to || !found.has(from) || !found.has(to)) continue
    found.get(from)!.add(to)
    found.get(to)!.add(from)
  }
  return found
}

/** One group per root, each node in that of its nearest root. */
function grow(roots: string[], links: Map<string, Set<string>>, destination: boolean): Group[] {
  const groups = new Map<string, Group>(
    roots.map((id) => [id, { destination, members: [id], parents: new Map() }]),
  )
  const owner = new Map(roots.map((id) => [id, id]))
  const queue = [...roots]
  for (const id of queue) {
    const group = groups.get(owner.get(id)!)!
    for (const next of links.get(id)!) {
      if (owner.has(next)) continue
      owner.set(next, owner.get(id)!)
      group.members.push(next)
      group.parents.set(next, id)
      queue.push(next)
    }
  }
  return [...groups.values()]
}

function component(start: string, links: Map<string, Set<string>>) {
  const found = new Set([start])
  for (const id of found) for (const next of links.get(id)!) found.add(next)
  return found
}

function groupsOf(graph: Graph): Group[] {
  const links = neighbours(graph)
  const isDestination = new Set(
    graph.nodes.filter((n) => n.type === 'AudioDestinationNode').map((n) => n.id),
  )
  const seen = new Set<string>()
  const groups: Group[] = []
  const loose: string[] = []
  for (const { id } of graph.nodes) {
    if (seen.has(id)) continue
    const ids = component(id, links)
    for (const member of ids) seen.add(member)
    const members = graph.nodes.map((n) => n.id).filter((n) => ids.has(n))
    const destinations = members.filter((n) => isDestination.has(n))
    if (destinations.length) groups.push(...grow(destinations, links, true))
    else if (members.length === 1) loose.push(id)
    else {
      // sorting is stable: of equals, the first in the graph
      const [most] = members.toSorted((a, b) => links.get(b)!.size - links.get(a)!.size)
      groups.push(...grow([most!], links, false))
    }
  }
  const [first, ...rest] = loose
  if (first)
    groups.push({
      destination: false,
      members: loose,
      parents: new Map(rest.map((id) => [id, first])),
    })
  return [...groups.filter((g) => g.destination), ...groups.filter((g) => !g.destination)]
}

const angleOf = (hex: Hex, width = 1) => {
  const { x, y } = centerOf(hex, width)
  return Math.atan2(y, x)
}

/** How far two directions are apart, in radians. */
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** The anchors of one group around the origin. */
function place(
  { members, parents }: Group,
  widths: ReadonlyMap<string, number>,
  /** For `child>parent`, the direction from the parent that reads best: 0 is right, π left. */
  flows: ReadonlyMap<string, number>,
) {
  const [center, ...others] = members
  const cells = new Map([[center!, origin]])
  const taken = new Set<string>()
  const take = (id: string, anchor: Hex) => {
    for (const hex of cellsOf(anchor, widths.get(id)!)) taken.add(cellKey(hex))
  }
  take(center!, origin)
  const first = others.filter((id) => parents.get(id) === center)
  for (const id of others) {
    const parent = cells.get(parents.get(id)!)!
    const width = widths.get(id)!
    const index = first.indexOf(id)
    // those next to the centre spread out from the left, the others follow theirs
    // next to its parent, on the side that makes the signal run left to right
    const flow = flows.get(`${id}>${parents.get(id)}`)
    if (flow !== undefined) {
      const next = ring(parent, 1).filter((h) => !taken.has(cellKey(h)))
      const from = toWorld(parent)
      const off = (h: Hex) => {
        const to = toWorld(h)
        return Math.round(apart(Math.atan2(to.y - from.y, to.x - from.x), flow) * 1e6)
      }
      const cell = next.toSorted((a, b) => off(a) - off(b))[0]
      if (cell) {
        cells.set(id, cell)
        take(id, cell)
        continue
      }
    }
    const aim = index < 0 ? angleOf(parent) : Math.PI + (index * 2 * Math.PI) / first.length
    let free: Hex[] = []
    for (let k = distance(parent, origin) + 1; !free.length; k++)
      free = ring(origin, k).filter((h) =>
        cellsOf(h, width).every((cell) => !taken.has(cellKey(cell))),
      )
    // rounded, so that two equally far cells tie
    const off = (h: Hex) => Math.round(apart(angleOf(h, width), aim) * 1e6)
    const cell = free.toSorted((a, b) => off(a) - off(b))[0]!
    cells.set(id, cell)
    take(id, cell)
  }
  return cells
}

interface Box {
  left: number
  right: number
  bottom: number
  top: number
}

const widen = (box: Box, hex: Hex) => {
  const { x, y } = toWorld(hex)
  box.left = Math.min(box.left, x)
  box.right = Math.max(box.right, x)
  box.bottom = Math.min(box.bottom, y)
  box.top = Math.max(box.top, y)
}

/** Where to move a group: close to the others, and leaving all of it as compact as can be. */
function offsetFor(group: Hex[], placed: Hex[], blocked: ReadonlySet<string>, around: Box) {
  const tried = new Set<string>()
  let best: { rank: number[]; offset: Hex } | undefined
  for (const near of placed)
    for (const target of ring(near, 2))
      for (const cell of group) {
        const offset = { q: target.q - cell.q, r: target.r - cell.r }
        if (tried.has(cellKey(offset))) continue
        tried.add(cellKey(offset))
        const moved = group.map((h) => ({ q: h.q + offset.q, r: h.r + offset.r }))
        if (moved.some((h) => blocked.has(cellKey(h)))) continue
        const box = { ...around }
        for (const hex of moved) widen(box, hex)
        const size = Math.max((box.right - box.left + 2) / LAYOUT.aspect, box.top - box.bottom + 2)
        // rounded, so that equal sizes tie
        const rank = [Math.round(size * 1e6), distance(offset, origin), offset.q, offset.r]
        const first = best ? rank.findIndex((value, i) => value !== best!.rank[i]) : 0
        if (!best || (first >= 0 && rank[first]! < best.rank[first]!)) best = { rank, offset }
      }
  return best!.offset
}

/**
 * An anchor for every node. The same graph always gives the same ones. A tip does not
 * shape the layout: it goes to the free cell closest to the middle of what it is about.
 */
export function layoutGraph(graph: Graph): Map<string, Hex> {
  // the honeycomb and the boxes both ask for the same graph, one after the other
  let found = laid.get(graph)
  if (!found) laid.set(graph, (found = layoutAll(graph)))
  return new Map(found)
}
const laid = new WeakMap<Graph, Map<string, Hex>>()

function layoutAll(graph: Graph): Map<string, Hex> {
  const known = new Set(graph.nodes.map((n) => n.id))
  const tips = new Set(
    graph.edges.filter((e) => e.kind === 'tip' && known.has(e.from)).map((e) => e.from),
  )
  if (!tips.size) return layoutNodes(graph)
  const result = layoutNodes({
    nodes: graph.nodes.filter((n) => !tips.has(n.id)),
    edges: graph.edges.filter((e) => e.kind !== 'tip'),
  })
  const widths = new Map(graph.nodes.map((n) => [n.id, widthOf(n.type)]))
  const taken = new Set(
    [...result].flatMap(([id, cell]) => cellsOf(cell, widths.get(id)!).map(cellKey)),
  )
  for (const id of tips) {
    const points = graph.edges.flatMap((e) => {
      const cell = e.from === id ? result.get(e.to) : undefined
      return cell ? [centerOf(cell, widths.get(e.to)!)] : []
    })
    const middle = {
      x: points.reduce((sum, p) => sum + p.x, 0) / (points.length || 1),
      y: points.reduce((sum, p) => sum + p.y, 0) / (points.length || 1),
    }
    const cell = nearestFree(middle, taken)
    result.set(id, cell)
    taken.add(cellKey(cell))
  }
  return result
}

function layoutNodes(graph: Graph): Map<string, Hex> {
  const widths = new Map(graph.nodes.map((n) => [n.id, widthOf(n.type)]))
  const types = new Map(graph.nodes.map((n) => [n.id, n.type]))
  // A constant and a gain feeding each other, as Tone.js makes them, in chains: the one
  // that feeds is to the left of the one that is fed, wherever the chain is. Only where
  // the one that is fed has no other input.
  const flows = new Map<string, number>()
  const fed = new Map<string, number>()
  for (const { to } of graph.edges) fed.set(to, (fed.get(to) ?? 0) + 1)
  for (const { from, to } of graph.edges) {
    const [a, b] = [types.get(from), types.get(to)]
    if (a === b || !a || !b || !PLUMBING.has(a) || !PLUMBING.has(b)) continue
    // a gain with other inputs is a part of a signal path, not of a chain
    if (fed.get(to) !== 1) continue
    flows.set(`${from}>${to}`, Math.PI)
    flows.set(`${to}>${from}`, 0)
  }
  const result = new Map<string, Hex>()
  const placed: Hex[] = []
  /** Cells taken, and those next to them: groups keep an empty cell between. */
  const blocked = new Set<string>()
  const box = { left: 0, right: 0, bottom: 0, top: 0 }
  // largest first, and sorting is stable
  for (const group of groupsOf(graph).toSorted((a, b) => b.members.length - a.members.length)) {
    const cells = place(group, widths, flows)
    const all = [...cells].flatMap(([id, cell]) => cellsOf(cell, widths.get(id)!))
    const offset = placed.length ? offsetFor(all, placed, blocked, box) : origin
    const moved = (hex: Hex) => ({ q: hex.q + offset.q, r: hex.r + offset.r })
    for (const [id, cell] of cells) result.set(id, moved(cell))
    for (const hex of all.map(moved)) {
      placed.push(hex)
      widen(box, hex)
      for (const near of [hex, ...ring(hex, 1)]) blocked.add(cellKey(near))
    }
  }
  return result
}

/**
 * The anchors with some nodes put where the user wants them. Those in the way move
 * aside.
 */
export function pinned(
  cells: Map<string, Hex>,
  pins: ReadonlyMap<string, Hex>,
  widths: ReadonlyMap<string, number> = new Map(),
) {
  if (!pins.size) return cells
  const result = new Map<string, Hex>()
  const taken = new Set<string>()
  const width = (id: string) => widths.get(id) ?? 1
  const fits = (id: string, hex: Hex) =>
    cellsOf(hex, width(id)).every((cell) => !taken.has(cellKey(cell)))
  const put = (id: string, hex: Hex) => {
    // two can be put into one cell by editing the file: the second goes next to it
    const at = fits(id, hex) ? hex : nearestFree(centerOf(hex, width(id)), taken, width(id))
    result.set(id, at)
    for (const cell of cellsOf(at, width(id))) taken.add(cellKey(cell))
  }
  // the widest first: a file from before they took more cells has others in theirs
  for (const id of [...cells.keys()].toSorted((a, b) => width(b) - width(a)))
    if (pins.has(id)) put(id, pins.get(id)!)
  const others = [...cells].filter(([id]) => !pins.has(id))
  const inTheWay = others.filter(([id, hex]) => !fits(id, hex))
  // first those that can stay, so that none of them is pushed by one that moves
  for (const [id, hex] of others) if (!inTheWay.some(([other]) => other === id)) put(id, hex)
  for (const [id, hex] of inTheWay) put(id, hex)
  return result
}
