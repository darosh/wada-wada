// The nodes and links of the graph as 3D objects.
import { Container3D, Material3D, Mesh3D, Sprite3D, type Pointer3DEvent } from '@pixi/3d'
import type { Graph, GraphNode, NodeLive } from '@wada-wada/graph'
import { type Renderer } from 'pixi.js'
import { cellKey, type Hex, toWorld } from './hex.ts'
import { cellsOf, centerOf, widthOf } from './footprint.ts'
import { layoutGraph, pinned } from './layout.ts'
import { basis, type Basis } from './basis.ts'
import { BALL, FLOORS, LINK, MIX, MOTION, NODE, RING, SEGMENTS } from './config.ts'
import { endsKey, LinkRoutes, ROUTE_BUDGET } from './link-routes.ts'
import { renderMode } from './render-mode.ts'
import { eventReads, eventValues, midiRefreshes, retyped } from './scene-values.ts'
import {
  applyPart,
  createNode,
  eraseDrawn,
  keepPorts,
  showPorts,
  sketchNode,
  type Node,
} from './scene-node.ts'
import { type Link, pointsOf, ribbonLink } from './link-shapes.ts'
import { Kit } from './scene-kit.ts'
import type { ViewScene } from './view-scene.ts'
import { Glide } from './ease.ts'
import {
  type Edges,
  edgesAt,
  edgesIn,
  endsOf,
  linkEnd,
  placeAt,
  portsOf,
  type Port,
} from './ports.ts'
import { type End } from './route.ts'
import { iconOf } from './nodes/icons.ts'
import { kindOf } from './nodes/index.ts'
import { DEFAULT as KEYBOARD, keyAt } from './nodes/keyboard.ts'
import { WINDOW as MONITORED, type Played } from './nodes/monitor.ts'
import { onPad } from './nodes/pad.ts'
import { saysText, TIP_BOX } from './nodes/tip.ts'
import type { NodeKind } from './nodes/kind.ts'
import type { Shape } from './nodes/shape.ts'
import { level, smooth } from './signal.ts'
import type { ViewState } from './hud-text.ts'
import type { Theme } from './theme.ts'
import { linkCurve, ringDashes, type Vec3 } from './line.ts'
import { sameData } from './same-data.ts'
import { driftPhase } from './drift.ts'

import {
  biasOf,
  dotsOf,
  frontBias,
  glowOf,
  linkBase,
  linkMaterial,
  type Part,
} from './scene-shapes.ts'

type Position = { x: number; y: number; z: number }

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** How far along an axis a place in the plane is. */
const along = (x: number, y: number, [a, b]: Vec3) => x * a + y * b

/** Whether a turn of the camera is no turn: it looks straight down at the floors. */
const straight = ({ x, y, z }: { x: number; y: number; z: number }) => Math.hypot(x, y, z) < 1e-3

export class Scene implements ViewScene {
  readonly root = new Container3D()
  #kit: Kit
  /** The last known values of nodes that show them, which outlive their instances. */
  #values = new Map<string, object>()
  /** What cannot be edited, by node. */
  #locked: Record<string, readonly string[]> = {}
  /** What is under the pointer: a node with the zone that can be changed, or a link. */
  #hovered: { node?: string; zone?: string; link?: string } = {}
  /** The key that is held on a keyboard. */
  #keys = new Map<string, number[]>()
  /** The notes that are sent to a keyboard or a pad now, by node. */
  #heard = new Map<string, number[]>()
  /** How far the dashes around selected nodes have moved. */
  #march = 0
  /** Seconds that it has played, for pictures that move. */
  #time = 0
  /** The node that is being changed by hand: what plays does not move it. */
  #holding?: string
  /** By node and link id. */
  #nodes = new Map<string, Node>()
  #links = new Map<string, Link>()
  #graph?: Graph
  /** The type that each node id had when last seen, kept through graphs that lack it. */
  #types = new Map<string, string>()
  /** How the camera is turned. */
  #turn = { x: 0, y: 0, z: 0, w: 1 }
  /** The floor of each node, 0 for those not in it. Kept while nodes are built again. */
  #floors = new Map<string, number>()
  /** The floors that are not seen, with their nodes and links. */
  #hidden: ReadonlySet<number> = new Set()
  /** How far each node has turned from its floor to the camera, 0 to 1. Kept like the floors. */
  #facing = new Map<string, Glide>()
  #chosen = new Set<string>()
  #wireframe = false
  /** The text that stands for a type, in place of its picture, while labels are on. */
  #named: Record<string, string> = {}
  #balls = false
  /** The signal dots run along the links. */
  #flow = false
  /** Parameters that nothing is connected to, shown as inputs for a node: to be wired to. */
  #offers: ReadonlyMap<string, readonly string[]> = new Map()
  /** Links that mute or solo closed. */
  #closed = new Set<string>()
  /** Dashes of the rims of soloed nodes that have passed. */
  #spin = 0
  /** The ports as they are drawn, by node. */
  #seen = new Map<string, Port[]>()
  /** What the nodes are doing now, by id. */
  #signals: Record<string, NodeLive> = {}
  /** How many of each node were made, as last told. */
  #made?: Map<string, number>
  /** The nodes that are off the grid: their links are not routed. */
  #moving = new Set<string>()
  /** The routes of the links before the graph was built again, by the id of the edge. */
  #routes = new Map<string, Pick<Link, 'flat' | 'routed' | 'route'>>()
  /** The edges at each node. */
  #edges: Edges = { nodes: new Map(), incoming: new Map(), outgoing: new Map() }
  /** The ports of each node as seen head on, which decides what goes around what. */
  #head = new Map<string, Port[]>()
  /** Where the links go around the nodes, and which are routed anew. */
  #routing = new LinkRoutes()
  /** How many cells each node takes. */
  #widths = new Map<string, number>()
  /** Where each node is, and its anchor: the leftmost cell it takes. */
  readonly centers = new Map<string, Position>()
  readonly cells = new Map<string, Hex>()
  /** A button went down on a node. */
  onpress?: (id: string, event: Pointer3DEvent) => void

  constructor(renderer: Renderer, theme: Theme) {
    this.#kit = new Kit(renderer, theme)
  }

  widthOf(id: string) {
    return this.#widths.get(id) ?? 1
  }

  /** From the middle of a node to that of its first and last cell, in the world. */
  halfOf(id: string) {
    return centerOf({ q: 0, r: 0 }, this.widthOf(id)).x
  }

  /** The cells that all nodes take, or all but one, or those of one floor. */
  covered(but?: string, floor?: number) {
    return [...this.cells].flatMap(([id, anchor]) =>
      id === but || (floor !== undefined && this.floorOf(id) !== floor)
        ? []
        : cellsOf(anchor, this.widthOf(id)),
    )
  }

  /** The floor that a node is on. */
  floorOf(id: string) {
    return this.#floors.get(id) ?? 0
  }

  /** Whether a node is on a floor that is seen. */
  shown(id: string) {
    return !this.#hidden.has(this.floorOf(id))
  }

  /** Takes the nodes and links of these floors out of sight, and brings back the others. */
  setHidden(floors: ReadonlySet<number>) {
    this.#hidden = new Set(floors)
    for (const [id, { group }] of this.#nodes) group.visible = this.shown(id)
    for (const link of this.#links.values())
      link.mesh.visible = this.shown(link.edge.from) && this.shown(link.edge.to)
  }

  /** Where the nodes of a floor are, in the world. */
  zOf(floor: number) {
    return floor * FLOORS.gap
  }

  /** The cells that nodes take, by floor. */
  floorCells() {
    const floors = new Map<number, Hex[]>()
    for (const [id, anchor] of this.cells) {
      const floor = this.floorOf(id)
      floors.set(floor, [...(floors.get(floor) ?? []), ...cellsOf(anchor, this.widthOf(id))])
    }
    return floors
  }

  /** Takes effect with the next `build`: what is on screen is drawn with the old one. */
  setTheme(theme: Theme) {
    this.#kit.next = theme
  }

  /** Puts the text on a tip, and lets go of the textures of texts that no tip has now. */
  #say(node: Node, text: string) {
    const { key, texture } = this.#kit.text.said(text, this.#kit.theme.palette(node.type).text)
    if (node.said?.key === key) return
    if (node.said) node.said.sprite.texture = texture
    else {
      const sprite = new Sprite3D({
        texture,
        width: TIP_BOX.width,
        height: TIP_BOX.height,
        position: { x: 0, y: 0, z: NODE.above },
        alphaMode: 'blend',
        billboardMode: 'none',
      })
      node.face.addChild(sprite)
      node.said = { sprite, key }
    }
    node.said.key = key
    this.#kit.text.keepTips(new Set([...this.#nodes.values()].map((n) => n.said?.key)))
  }

  #apply(part: Part, highlight?: Material3D) {
    applyPart(this.#kit, this.#wireframe, part, highlight)
  }

  /** Counts what changed how the scene looks that no input and no tick tells of: a picture drawn again. */
  changes = 0

  /** Whether something goes on in the scene that changes it by itself, as a ring that turns. */
  busy() {
    if (this.#chosen.size) return true
    for (const node of this.#nodes.values()) if (node.dashed) return true
    return false
  }

  #sketch(node: Node, shapes: Shape[]) {
    this.changes++
    sketchNode(this.#kit, this.#wireframe, node, shapes)
  }

  /** Puts a new node in the scene. */
  #node(id: string, type: string) {
    const width = this.widthOf(id)
    const glide = this.#facing.get(id) ?? new Glide(this.#faces(id) ? 1 : 0)
    this.#facing.set(id, glide)
    const node = createNode(this.#kit, {
      type,
      width,
      turn: this.#turnOf(glide.value),
      onpress: (event) => this.onpress?.(id, event),
    })
    this.root.addChild(node.group)
    this.#nodes.set(id, node)
    // a buffer source has the peaks of its buffer in place of its sign, which is the same, dimmed
    const icon = iconOf(type, this.#kit.theme, 0, 6, undefined, type === 'AudioBufferSourceNode')
    if (icon) this.#sketch(node, icon)
  }

  /** From the middle of a wide node to its end, in discs. */
  #reach(id: string) {
    return (this.halfOf(id) + NODE.radius) / NODE.radius
  }

  /** The note of the key at a place of a node, in discs from its middle, y down. */
  keyOf(id: string, at: { x: number; y: number }) {
    const type = this.#graph?.nodes.find((n) => n.id === id)?.type
    if (type === 'Keyboard') {
      const values = this.#values.get(id) as { pitch: number; range: number } | undefined
      return keyAt(at, this.#reach(id), values ?? KEYBOARD)
    }
    // a pad has one note, and all of its square plays it
    const values = this.#values.get(id) as { pitch: number } | undefined
    if (type === 'Pad' && values && onPad(at)) return values.pitch
  }

  /** A note starts or ends on a MIDI monitor, which shows it moving past. */
  note(id: string, note: number, on: boolean) {
    const was = this.#values.get(id) as { log?: readonly Played[] } | undefined
    if (!was) return
    const now = this.#time
    const log = (was.log ?? []).filter(
      ([, from, to]) => from <= now && now - (to ?? now) <= MONITORED,
    )
    if (on) log.push([note, now, null])
    else {
      const open = log.findLastIndex(([n, , to]) => n === note && to === null)
      if (open >= 0) log[open] = [note, log[open]![1], now]
    }
    this.setValues(id, { ...was, log })
  }

  /** Shows a key of a keyboard as held, or none of it. */
  hit(id: string, notes?: number | readonly number[]) {
    const list = notes === undefined ? [] : [notes].flat()
    if (list.length) this.#keys.set(id, list)
    else this.#keys.delete(id)
    const values = this.#values.get(id)
    if (!values) return
    // the picture of a pad shows that it is held, that of a keyboard which key is
    const type = this.#graph?.nodes.find((n) => n.id === id)?.type
    // a MIDI node shows the channels that sound
    const next =
      type === 'Pad'
        ? { ...values, held: list.length > 0 }
        : type === 'MidiIn' || type === 'MidiOut'
          ? { ...values, active: list }
          : { ...values, down: list }
    this.#values.set(id, next)
    this.#draw(id)
  }

  /** Shows the notes that are sent to a keyboard or a pad, as a dot on the keys of them. */
  heard(id: string, notes: readonly number[]) {
    if (notes.length) this.#heard.set(id, [...notes])
    else this.#heard.delete(id)
    const values = this.#values.get(id)
    if (!values) return
    this.#values.set(id, { ...values, monitored: notes.length ? [...notes] : undefined })
    this.#draw(id)
  }

  #clear() {
    // a graph that was changed a little is built again: its links keep their paths until routed anew
    this.#routes.clear()
    for (const [id, { flat, routed, route }] of this.#links)
      if (route) this.#routes.set(id, { flat, routed, route })
    // what was in the way stays known: the new cells are compared with it
    this.#routing.reset()
    this.#head.clear()
    for (const link of this.#links.values()) this.#destroyShapes(link)
    for (const { picture, ring } of this.#nodes.values()) {
      for (const part of picture.values()) eraseDrawn(part)
      ring.geometry.destroy(true)
    }
    for (const child of this.root.removeChildren()) child.destroy({ children: true })
    for (const { material } of this.#links.values()) material.destroy()
    this.#nodes.clear()
    this.#links.clear()
    this.#moving.clear()
    this.centers.clear()
    this.cells.clear()
  }

  #destroyShapes({ part }: Link) {
    part?.solid.geometry.destroy(true)
    part?.wire.geometry.destroy(true)
  }

  build(
    graph: Graph,
    pins: ReadonlyMap<string, Hex>,
    floors: ReadonlyMap<string, number> = new Map(),
  ) {
    this.#clear()
    this.#kit.adopt()
    this.#outdate(graph)
    this.#graph = graph
    this.#edges = edgesIn(graph)
    this.#widths = new Map(graph.nodes.map((n) => [n.id, widthOf(n.type)]))
    for (const [id, floor] of floors) this.#floors.set(id, floor)
    for (const [id, hex] of pinned(layoutGraph(graph), pins, this.#widths)) {
      this.cells.set(id, hex)
      this.centers.set(id, { ...centerOf(hex, this.widthOf(id)), z: this.zOf(this.floorOf(id)) })
    }
    const known = new Set(graph.nodes.map((n) => n.id))
    for (const id of [...this.#floors.keys(), ...this.#facing.keys()])
      if (!known.has(id)) {
        this.#floors.delete(id)
        this.#facing.delete(id)
      }
    for (const node of graph.nodes) this.#node(node.id, node.type)
    for (const edge of graph.edges) {
      const { id, from, to } = edge
      if (from === to || !this.centers.has(from) || !this.centers.has(to)) continue
      const material = linkMaterial(this.#kit.theme.link, id, this.#flow)
      const mesh = new Mesh3D({ material })
      this.root.addChild(mesh)
      this.#links.set(id, {
        edge,
        mesh,
        material,
        level: 0,
        flat: [],
        routed: false,
        points: [],
        ...this.#routes.get(id),
      })
    }
    this.#readEvents(graph)
    this.#read(this.#signals)
    for (const id of this.#values.keys()) this.#draw(id)
    this.#routes.clear()
    this.#arrange()
  }

  /** The channel, device and mode of MIDI nodes follow the graph, except on one that is held. */
  refreshMidi({ nodes }: Graph) {
    const valuesOf = (id: string) => this.#values.get(id) as Record<string, unknown> | undefined
    for (const [id, values] of midiRefreshes(nodes, valuesOf, this.#holding))
      this.setValues(id, values)
  }

  /** What is not in the code has its values in the graph: a tip, a pad, a keyboard. A press is kept. */
  #readEvents({ nodes }: Graph) {
    for (const [id, values] of eventReads(
      nodes,
      (id) => this.#values.get(id),
      (id, type, event) =>
        eventValues(type, event, {
          before: this.#values.get(id),
          idle: this.#kindOf(id)?.idle,
          running: this.#running,
          down: this.#keys.get(id),
          heard: this.#heard.get(id),
          target: this.#targetOf(event),
        }),
    ))
      this.#values.set(id, values)
  }

  /** The value that the parameter of a Parameter slider has now. */
  #targetOf(event: GraphNode['event']) {
    if (event?.kind !== 'slider' || !event.to || !event.param) return
    return this.#signals[event.to]?.params[event.param]?.value
  }

  /** Parameter sliders follow what their targets have, except one that is held. */
  #readSliders() {
    for (const { id, event } of this.#graph?.nodes ?? []) {
      const value = this.#targetOf(event)
      const was = this.#values.get(id)
      if (value !== undefined && was && id !== this.#holding)
        this.#values.set(id, { ...was, value })
    }
  }

  /** Forgets what is known of the nodes, which was of another document. */
  forget() {
    this.#values.clear()
    this.#signals = {}
    this.#types.clear()
    this.#floors.clear()
    this.#facing.clear()
  }

  /** Drops what is known of nodes that are of another type now. */
  #outdate({ nodes }: Graph) {
    for (const id of retyped(this.#types, nodes)) {
      this.#values.delete(id)
      const { [id]: _, ...rest } = this.#signals
      this.#signals = rest
    }
  }

  #kindOf(id: string): NodeKind | undefined {
    const node = this.#graph?.nodes.find((n) => n.id === id)
    return node && kindOf(node.type, node)
  }

  /** What a node shows, when its type shows more than a name and the values are known. */
  /** Whether a node is a tip, which is a rectangle and not a disc. */
  isTip(id: string) {
    return saysText(this.#nodes.get(id)?.type ?? '')
  }

  faceOf(id: string) {
    const kind = this.#kindOf(id)
    const values = this.#values.get(id)
    if (!kind || !values) return
    // locked by the code, or of no use with these values
    const off = new Set([...(this.#locked[id] ?? []), ...(kind.unused?.(values) ?? [])])
    return { kind, values, off }
  }

  setValues(id: string, values: object) {
    this.#values.set(id, values)
    this.#draw(id)
  }

  /** Keeps a node as it is set here, or lets go. */
  hold(id?: string) {
    this.#holding = id
  }

  setLocked(locked: Record<string, readonly string[]>) {
    this.#locked = locked
    for (const id of this.#values.keys()) this.#draw(id)
  }

  isChosen(id: string) {
    return this.#chosen.has(id)
  }

  /** Puts the picture of a node on it, drawn again only when what it shows changed. */
  #draw(id: string) {
    const node = this.#nodes.get(id)
    const face = this.faceOf(id)
    if (!node || !face) return
    const { kind, values, off } = face
    const chosen = this.#chosen.has(id)
    const time = kind.moves ? this.#time : 0
    const hover = this.#hovered.node === id ? this.#hovered.zone : undefined
    const hidden = Object.getOwnPropertySymbols(values).map((s) => (values as any)[s])
    const drawn = [
      values,
      hidden,
      off,
      chosen,
      time,
      hover,
      this.#hovered.node === id,
      this.#named[node.type],
    ]
    if (node.drawn && sameData(node.drawn, drawn)) return
    node.drawn = drawn
    const text = this.#named[node.type]
    if (node.label) node.label.visible = false
    if (text !== undefined && node.label) {
      node.label.texture = this.#kit.text.label(text, this.#kit.theme.palette(node.type).name)
      node.label.visible = true
      this.#sketch(node, [])
      return
    }
    // a type that has a text of its own, as its name is on the face of a node without a picture
    const say = kind.say?.(values)
    if (node.label && say) {
      const fill = this.#kit.theme.palette(node.type).text
      // the number of a slider shows when the pointer is over it or it is selected
      const slider = node.type === 'Slider'
      node.label.texture = slider
        ? this.#kit.text.figure(say, fill)
        : this.#kit.text.label(say, fill)
      node.label.visible = !slider || chosen || this.#hovered.node === id
    }
    if (saysText(node.type)) this.#say(node, (values as { text: string }).text)
    this.#sketch(
      node,
      kind.shapes(values, {
        theme: this.#kit.theme,
        palette: this.#kit.theme.palette(node.type),
        off,
        chosen,
        time,
        hover,
        reach: this.#reach(id),
      }),
    )
  }

  /** Puts a node at any point, off the grid. */
  moveTo(id: string, at: Position) {
    this.moveAll(new Map([[id, at]]))
  }

  /** Takes several nodes off the grid at once, and routes what they change once. */
  moveAll(places: ReadonlyMap<string, Position>) {
    const moved = new Set<string>()
    for (const [id, { x, y, z }] of places) {
      if (!this.#nodes.has(id)) continue
      if (!this.#moving.has(id)) {
        this.#moving.add(id)
        this.#routing.invalidate()
      }
      this.centers.set(id, { x, y, z })
      moved.add(id)
    }
    this.#arrange(moved)
  }

  /** Puts a node in a cell and routes everything again. */
  settle(id: string, cell: Hex) {
    this.settleAll(new Map([[id, cell]]))
  }

  /** Puts several nodes in their cells and routes what they change. */
  settleAll(cells: ReadonlyMap<string, Hex>, floors?: ReadonlyMap<string, number>) {
    const moved = new Set<string>()
    for (const [id, cell] of cells) {
      if (!this.#nodes.has(id)) continue
      this.#moving.delete(id)
      this.cells.set(id, cell)
      const floor = floors?.get(id)
      if (floor !== undefined) this.#floors.set(id, floor)
      this.centers.set(id, {
        ...centerOf(cell, this.widthOf(id)),
        z: this.zOf(this.floorOf(id)),
      })
      moved.add(id)
    }
    this.#routing.invalidate()
    this.#arrange(moved)
  }

  /**
   * Which cells are in the way of links now, and what changed since: a node that is
   * taken off the grid or put on it leaves or brings its cells.
   */
  /** The cells that nodes stand in, and so are in the way of links, by key: those that are moving are not. */
  #freeCells() {
    const next = new Map<string, { x: number; y: number }>()
    for (const [id, anchor] of this.cells) {
      if (this.#moving.has(id)) continue
      for (const h of cellsOf(anchor, this.widthOf(id))) next.set(cellKey(h), toWorld(h))
    }
    return next
  }

  /**
   * Places the nodes, their ports and the paths of the links. With `moved`, only what
   * these nodes change: their ports and those of the nodes that they are linked to, and
   * the links that end there. Routing is the costly part, so a link keeps its path until
   * its ends move, or a node that comes into the way or leaves it can change it.
   */
  #arrange(moved?: ReadonlySet<string>) {
    const until = renderMode.unlimited ? Infinity : performance.now() + ROUTE_BUDGET
    const near = this.#place(moved)
    this.#routing.refresh(() => this.#freeCells())
    // the links that end at these nodes have new ends
    const reshape = this.#reend(moved ? this.#linksAt(near) : this.#links.keys())
    this.#routing.revise(this.#links)
    // while nodes are moved nothing is in a hurry: a few in each frame when they rest
    if (!moved?.size) this.#routing.settle(until, reshape, this.#links)
    this.#routing.rest()
    this.#aim({ nodes: near, links: reshape })
    this.#paint()
  }

  /** Puts the groups of the nodes where their centers are, and the ports as seen head on. Returns the nodes whose ports changed. */
  #place(moved?: ReadonlySet<string>) {
    const near = new Set<string>()
    for (const id of moved ?? this.#nodes.keys()) {
      near.add(id)
      for (const e of edgesAt(this.#edges.incoming, id)) near.add(e.from)
      for (const e of edgesAt(this.#edges.outgoing, id)) near.add(e.to)
      const at = this.centers.get(id)
      const group = this.#nodes.get(id)?.group
      if (at && group) group.position.set(at.x, at.y, at.z)
    }
    // head on, which decides what goes around what
    const ports = portsOf(this.#graph!, this.centers, this.#offers, near, this.#edges)
    for (const [id, list] of ports) {
      const node = this.#nodes.get(id)
      if (!node) continue
      this.#head.set(id, list)
      keepPorts(this.#kit, node, list)
    }
    return near
  }

  /** Takes the ends of links from the ports, and routes those that this changes. */
  #reend(ids: Iterable<string>) {
    const end = (node: string, id: string): End => {
      const port = this.#head.get(node)!.find((p) => p.id === id)!
      return { at: linkEnd(port), angle: port.angle, center: port.center }
    }
    const reshape = new Set<string>()
    for (const id of ids) {
      const link = this.#links.get(id)
      if (!link) continue
      reshape.add(id)
      const { from, to } = link.edge
      const names = endsOf(link.edge)
      const [a, b] = (link.ends = [end(from, names.from), end(to, names.to)])
      if (this.#moving.has(from) || this.#moving.has(to)) {
        link.flat = linkCurve(a.at, a.angle, b.at, b.angle, SEGMENTS.link)
        link.routed = false
        link.route = undefined
        this.#routing.forget(id)
      } else if (link.route?.ends !== endsKey(a, b)) {
        this.#routing.route(link)
        this.#routing.forget(id)
      }
    }
    return reshape
  }

  /** The links that end at one of these nodes. */
  #linksAt(nodes: ReadonlySet<string>) {
    const ids = new Set<string>()
    for (const id of nodes) {
      for (const e of edgesAt(this.#edges.incoming, id)) ids.add(e.id)
      for (const e of edgesAt(this.#edges.outgoing, id)) ids.add(e.id)
    }
    return ids
  }

  /**
   * Places the ports and shapes the links for how the camera is turned. Ports stay
   * where they are head on, and only turn with the camera.
   */
  #aim(only?: { nodes: ReadonlySet<string>; links: ReadonlySet<string> }) {
    const { right, up } = basis(this.#turn)
    const seen = portsOf(this.#graph!, this.centers, this.#offers, only?.nodes, this.#edges)
    if (only) for (const [id, ports] of seen) this.#seen.set(id, ports)
    else this.#seen = seen
    for (const id of only?.nodes ?? this.#nodes.keys()) {
      const ports = this.#nodes.get(id)?.ports
      if (!ports) continue
      // each node is turned as far as it is: to its floor, or to the camera
      const mine = this.#basisOf(id)
      const mineBack = cross(mine.right, mine.up)
      for (const port of this.#seen.get(id)!) {
        const x = placeAt(port) * Math.cos(port.angle)
        const y = placeAt(port) * Math.sin(port.angle)
        const mesh = ports.get(port.id)!.mesh
        // from the middle of the node to that of the cell of the port
        const cell = port.center.x - this.centers.get(id)!.x
        // inside `face`, which has the turn of the camera: a place in the world is
        // expressed in the camera's frame
        const [rx, ry, rz] = [mine.right, mine.up, mineBack].map((axis) => along(x, y, axis))
        mesh.position.set(cell + rx!, ry!, rz!)
        // a triangle points the way of the signal, into the node
        // a note port stands on a corner that touches the node
        if (port.kind === 'param' || port.note) {
          const turn = Math.atan2(ry!, rx!) + (port.kind === 'param' ? Math.PI : 0)
          mesh.quaternion.set(0, 0, Math.sin(turn / 2), Math.cos(turn / 2))
        }
      }
    }
    for (const id of only?.links ?? this.#links.keys()) {
      const link = this.#links.get(id)
      if (link) this.#shape(link, { right, up })
    }
  }

  /** The ribbon of a link, turned to the camera. */
  #shape(link: Link, view: Basis) {
    link.points = pointsOf(link, {
      seen: this.#seen,
      centers: this.centers,
      basisOf: (id) => this.#basisOf(id),
    })
    ribbonLink(link, view, this.#kit.looks.linkLine, this.#wireframe)
  }

  /**
   * Turns the ports to the camera, and the ribbons of the links with them, which costs a lot on a
   * large patch. So it waits until the camera has turned a little (a quarter of a degree): a slow
   * turn of the camera is no more than that for a few frames, and nobody sees it.
   */
  orient({ x, y, z, w }: { x: number; y: number; z: number; w: number }) {
    const last = this.#turn
    // a turn that ends just short of the quarter of a degree would leave the nodes lying, or standing, as the camera was
    if (
      Math.hypot(x - last.x, y - last.y, z - last.z, w - last.w) < 2e-3 &&
      straight(last) === straight({ x, y, z })
    )
      return
    this.#turn = { x, y, z, w }
    this.#turnNodes(true)
  }

  /** A node faces the camera while it is the only one selected, and else lies on its floor. */
  #faces(id: string) {
    return this.#chosen.size === 1 && this.#chosen.has(id)
  }

  /** Between lying on its floor (0) and facing the camera (1). */
  #turnOf(part: number): [number, number, number, number] {
    const { x, y, z, w } = this.#turn
    if (part >= 1) return [x, y, z, w]
    if (part <= 0) return [0, 0, 0, 1]
    // from the identity: the same axis, a part of the angle
    const angle = 2 * Math.acos(Math.min(1, Math.max(-1, w)))
    const axis = Math.hypot(x, y, z)
    if (axis < 1e-9) return [0, 0, 0, 1]
    const half = (angle * part) / 2
    const k = Math.sin(half) / axis
    return [x * k, y * k, z * k, Math.cos(half)]
  }

  /** The right and up of a node as it is turned now. */
  #basisOf(id: string) {
    const { x, y, z, w } = this.#nodes.get(id)?.face.quaternion ?? this.#turn
    return basis({ x, y, z, w })
  }

  /** Turns each node by how far it has gone; with `always` they are all put right. */
  #turnNodes(always = false) {
    let moved = always
    for (const [id, node] of this.#nodes) {
      const glide = this.#facing.get(id)
      if (!glide) continue
      if (!glide.moving && !always) continue
      const [x, y, z, w] = this.#turnOf(glide.value)
      node.face.quaternion.set(x, y, z, w)
      moved = true
    }
    if (moved && this.#graph) this.#aim()
  }

  /**
   * Whether a node shows its disc to the camera, which is when what it shows can be taken
   * hold of: it faces the camera, or the camera looks straight down at its floor.
   */
  upright(id: string) {
    const turned = (this.#facing.get(id)?.value ?? 0) > 1 - 1e-3
    return turned || straight(this.#turn)
  }

  /** Gives each mesh its shape and look, for the way of drawing and the selection. */
  #paint() {
    const { chosenLink, chosenLine, portLine } = this.#kit.looks
    const paint = (part: Part, highlight?: Material3D) => this.#apply(part, highlight)
    for (const [id, node] of this.#nodes) {
      const { body, picture, balls, ring, ports } = node
      for (const part of [...body, ...picture.values()]) paint(part)
      for (const ball of balls) {
        paint(ball)
        ball.mesh.visible = this.#balls
      }
      const chosen = this.#chosen.has(id)
      const hovered = this.#hovered.node === id
      ring.material = chosen ? chosenLine : portLine
      ring.visible = chosen || hovered
      if (chosen) node.turnFrom ??= this.#march
      else node.turnFrom = undefined
      // one that is only under the pointer stands still
      if (!chosen && node.phase) this.#turnRing(node, 0)
      for (const port of ports.values()) paint(port)
      showPorts(node, this.#seen.get(id), chosen || hovered)
    }
    for (const [id, { part }] of this.#links)
      paint(part!, this.#chosen.has(id) ? chosenLink : undefined)
  }

  /** Routes the links that still have an old path, a few at a time. */
  #catchUp() {
    if (this.#routing.pending && this.#graph) this.#arrange(new Set())
  }

  /** Moves the dashes of the outline of a node to a phase. */
  #turnRing(node: Node, phase: number) {
    const { ring, width } = node
    node.phase = phase
    const half = width > 1 ? centerOf({ q: 0, r: 0 }, width).x : 0
    const box = saysText(node.type) ? TIP_BOX : undefined
    ring.geometry.positions = ringDashes(half, BALL.radius, phase, box)
  }

  /**
   * Crosses out the muted nodes and dims them, marks the bypassed ones with a slash, dims the silenced ones and dashes the rims of the soloed ones.
   */
  mark({
    muted = [],
    bypassed = [],
    silenced = [],
    soloed = [],
    closed = [],
  }: Pick<ViewState, 'muted' | 'bypassed' | 'silenced' | 'soloed' | 'closed'>) {
    this.#closed = new Set(closed)
    this.#dash(soloed)
    const lists = { muted, bypassed, silenced }
    const marked = ['muted', 'bypassed', 'silenced'] as const
    for (const [id, node] of this.#nodes) {
      const of = marked.find((name) => lists[name].includes(id))
      if (node.marks?.of === of) continue
      for (const mesh of node.marks?.meshes ?? []) mesh.destroy()
      node.marks = undefined
      if (!of) continue
      const { cap, text } = this.#kit.theme.palette(node.type)
      const veil = this.#kit.veil(cap)
      const meshes = [new Mesh3D({ geometry: this.#kit.markShapes.veil, material: veil })]
      if (of === 'muted' || of === 'bypassed')
        meshes.push(
          ...this.#kit.markShapes.cross
            .slice(0, of === 'muted' ? 2 : 1)
            .map((geometry) => new Mesh3D({ geometry, material: this.#kit.flat(text) })),
        )
      for (const [i, mesh] of meshes.entries()) {
        mesh.position.set(0, 0, ((MIX.layer + Math.min(i, 1)) * NODE.layer) / NODE.radius)
        node.front.addChild(mesh)
      }
      node.marks = { of, meshes }
    }
  }

  #dash(soloed: readonly string[]) {
    let changed = false
    for (const [id, node] of this.#nodes) {
      const dashed = soloed.includes(id)
      const rim = node.body[1]
      if (!rim || dashed === !!node.dashed) continue
      node.dashed = dashed
      const shapes = this.#kit.bodyShapes(node.width)
      rim.solid.geometry = dashed ? shapes.rimDashed : shapes.rim
      rim.wire.geometry = dashed ? shapes.rimDashedWire : shapes.rimWire
      if (!dashed) rim.mesh.quaternion.set(0, 0, 0, 1)
      changed = true
    }
    // which puts the new shapes on the meshes
    if (changed) this.#paint()
  }

  /** Which types show a text and not their picture: `{}` for none. */
  setLabels(named: Record<string, string>) {
    if (JSON.stringify(named) === JSON.stringify(this.#named)) return
    this.#named = named
    for (const id of this.#values.keys()) this.#draw(id)
  }

  show(selected: readonly string[], wireframe: boolean, balls: boolean, flow = false) {
    this.#chosen = new Set(selected)
    // one selected node turns to the camera; with more, or none, all lie on their floor
    for (const [id, glide] of this.#facing) glide.to(this.#faces(id) ? 1 : 0, MOTION.billboard)
    this.#wireframe = wireframe
    this.#balls = balls
    if (flow !== this.#flow) {
      this.#flow = flow
      for (const link of this.#links.values()) {
        link.dots = undefined
        link.material.baseColor = linkBase(this.#kit.theme.link, flow)
      }
    }
    for (const id of this.#values.keys()) this.#draw(id)
    this.#paint()
  }

  /**
   * Takes what the nodes are doing. A node with many instances has no meter: when
   * another one was made while playing, its links flash.
   */
  live(nodes: Record<string, NodeLive>, playing: boolean) {
    this.#signals = nodes
    if (playing && !this.#sounded)
      this.#sounded = Object.values(nodes).some((node) => (node.signal?.peak ?? 0) > 0)
    this.#read(nodes)
    this.#readSliders()
    for (const id of this.#values.keys()) this.#draw(id)
    const before = this.#made
    this.#made = new Map(Object.entries(nodes).map(([id, node]) => [id, node.created]))
    if (!before || !playing) return
    for (const link of this.#links.values()) {
      const node = nodes[link.edge.from]
      if (node && !node.signal && node.created > (before.get(link.edge.from) ?? 0)) link.level = 1
    }
  }

  /** Takes the values of the nodes that show them. */
  #read(nodes: Record<string, NodeLive>) {
    for (const [id, node] of Object.entries(nodes)) {
      const kind = this.#kindOf(id)
      // what has an idle look keeps it until the code runs
      const values =
        id === this.#holding || (kind?.idle && !this.#running)
          ? undefined
          : kind?.read(node, this.#values.get(id) ?? this.#shown(id))
      if (values) this.#values.set(id, values)
    }
  }

  /** What the block says an analyser shows, for it to start as. */
  #shown(id: string) {
    const shows = this.#graph?.nodes.find((n) => n.id === id)?.shows
    return shows && { mode: shows }
  }

  #running = false

  /**
   * Whether anything of this run has sounded yet. Until then the links keep their look of a stopped
   * patch: what is read is of the run before, or is the silence of a context that has not started
   * to render, and a link would flash and go dark before its signal comes.
   */
  #sounded = false

  /** Nodes that look different while the code does not run take their idle look, or let go of it. */
  #run(playing: boolean) {
    this.#running = playing
    this.#sounded = false
    for (const id of this.#nodes.keys()) {
      const idle = this.#kindOf(id)?.idle
      if (!idle) continue
      const was = this.#values.get(id) ?? {}
      if (!playing) this.#values.set(id, { ...was, ...idle })
      else
        // only what the idle look set: the rest is of the document, and not known live
        this.#values.set(
          id,
          Object.fromEntries(Object.entries(was).filter(([key]) => !(key in idle))),
        )
      this.#draw(id)
    }
  }

  /** The node under the pointer, if any. */
  get hoveredNode() {
    return this.#hovered.node
  }

  /** Lights up what is under the pointer, or nothing. */
  hover(next: { node?: string; zone?: string; link?: string }) {
    const { node, zone, link } = this.#hovered
    if (next.node === node && next.zone === zone && next.link === link) return
    this.#hovered = next
    for (const id of [node, next.node]) if (id !== undefined) this.#draw(id)
    if (this.#graph) this.#paint()
  }

  /** Brings the glow of the links closer to their signals, `ms` after the last time. */
  tick(ms: number, playing: boolean) {
    if (playing !== this.#running) this.#run(playing)
    this.#catchUp()
    for (const glide of this.#facing.values()) glide.tick(ms)
    this.#turnNodes()
    this.#march = (this.#march + (ms / 1000) * RING.speed) % 1
    for (const [id, node] of this.#nodes)
      if (this.#chosen.has(id)) {
        // from where it stood when it was chosen, not from the shared march
        node.turnFrom ??= this.#march
        this.#turnRing(node, (((this.#march - node.turnFrom) % 1) + 1) % 1)
      }
    this.#turnRims(ms)
    if (playing) {
      this.#time += ms / 1000
      this.#kit.setPhase(driftPhase(this.#time))
      for (const id of this.#values.keys()) if (this.#kindOf(id)?.moves) this.#draw(id)
    }
    for (const [id, link] of this.#links) this.#glowLink(id, link, ms, playing)
  }

  /** Brings the glow and the opacity of a link closer to its signal. */
  #glowLink(id: string, link: Link, ms: number, playing: boolean) {
    const { from, kind, output } = link.edge
    // only output 0 is metered
    // a meter is before the gates: a closed link has nothing of it
    const metered = playing && this.#sounded && output === 0 && !this.#closed.has(id)
    const peak = metered ? this.#signals[from]?.signal?.peak : undefined
    link.level = smooth(link.level, level(peak ?? 0, kind), ms)
    const glow = glowOf(this.#flow)
    const lit = id === this.#hovered.link ? glow.hover : 0
    const shown = Math.max(link.level, lit)
    const strength = glow.dim + glow.bright * shown
    const { emissive } = link.material
    if (emissive && link.strength !== strength) {
      link.strength = emissive.strength = strength
      this.changes++
    }
    // the dots run with the signal only, not with the pointer
    if (link.dots !== link.level) {
      link.dots = link.level
      Object.assign(link.material.data, dotsOf(link.level, kind !== 'audio', this.#flow))
      this.changes++
    }
    // more or less of it, as the patch plays or is stopped
    const front = lit > 0
    if (link.front !== front) {
      link.front = front
      // blended links have no depth to be in front by: an opaque one has
      link.material.alphaMode = front ? 'opaque' : 'blend'
      link.material.state.polygonOffset = front ? frontBias() : biasOf(id)
      link.mesh.invalidate()
      this.changes++
    }
    // under the pointer or selected, the whole of it is seen
    const idle = playing && this.#sounded ? LINK.idle.play : LINK.idle.stop
    const whole = lit > 0 || this.#chosen.has(id)
    const opacity = whole ? 1 : idle + (1 - idle) * Math.min(link.level, 1)
    if (link.opacity !== opacity) {
      link.opacity = link.material.alpha = opacity
      this.changes++
    }
  }

  #turnRims(ms: number) {
    this.#spin = (this.#spin + (ms / 1000) * MIX.speed) % (SEGMENTS.bodyWire / 2)
    // a dash and its gap are two pieces
    const half = (this.#spin * 2 * Math.PI) / SEGMENTS.bodyWire
    for (const node of this.#nodes.values())
      if (node.dashed) node.body[1]!.mesh.quaternion.set(0, 0, Math.sin(half), Math.cos(half))
  }

  /** How strongly a link glows. */
  glow(id: string) {
    return this.#links.get(id)?.level
  }

  /** The node that was hit. */
  idOf(target: unknown) {
    for (const [id, { hit }] of this.#nodes) if (hit === target) return id
  }

  /** Shows these parameters as inputs, by node, besides the ports that links have. */
  setOffers(offers: ReadonlyMap<string, readonly string[]>) {
    if (JSON.stringify([...offers]) === JSON.stringify([...this.#offers])) return
    this.#offers = offers
    if (this.#graph) this.#arrange()
  }

  /** The ports of a node, as drawn. */
  portsOf(id: string): readonly Pick<Port, 'id' | 'kind' | 'connected' | 'tip'>[] {
    return this.#seen.get(id) ?? []
  }

  /** Where a port of a node is in the world. */
  portAt(id: string, port: string): Vec3 | undefined {
    const node = this.#nodes.get(id)
    const mesh = node?.ports.get(port)?.mesh
    const center = this.centers.get(id)
    if (!mesh || !center) return
    const { right, up } = this.#basisOf(id)
    const back = cross(right, up)
    const { x, y, z } = mesh.position
    const at = (k: 0 | 1 | 2) => x * right[k] + y * up[k] + z * back[k]
    return [center.x + at(0), center.y + at(1), center.z + at(2)]
  }

  /** The points along each link, as drawn. */
  *paths(): Iterable<[string, Vec3[]]> {
    for (const [id, { points, edge }] of this.#links)
      if (this.shown(edge.from) && this.shown(edge.to)) yield [id, points]
  }

  destroy() {
    this.#clear()
    this.#kit.destroy()
  }
}
