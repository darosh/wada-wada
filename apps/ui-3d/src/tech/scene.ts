// The technical scene: every node a box on the row grid, with its params listed.
import { Container3D, FlatMaterial, Geometry3D, Mesh3D, type Pointer3DEvent } from '@pixi/3d'
import type { Graph, GraphEdge, NodeLive } from '@wada-wada/graph'
import type { Renderer } from 'pixi.js'
import { FLOORS, NODE, TECH } from '../config.ts'
import type { Hex } from '../hex.ts'
import type { ViewState } from '../hud-text.ts'
import { namedGroupsOf } from '../group.ts'
import { typeName } from '../labels.ts'
import type { Vec3 } from '../line.ts'
import { edgesIn, endsOf, type Edges, type Port } from '../ports.ts'
import { discData } from '../solid.ts'
import type { Theme } from '../theme.ts'
import type { ViewScene } from '../view-scene.ts'
import { TechBox, type Look } from './box.ts'
import { outlineOf } from './group.ts'
import { placeBoxes } from './layout.ts'
import { techPortsOf, type TechPort } from './ports.ts'
import { sizeOf } from './size.ts'
import { TechText } from './text.ts'

/** A number as a few characters, the most that a row keeps room for. */
export const figure = (value: number) => {
  const text = String(Number(value.toPrecision(4)))
  return text.length > TECH.valueChars ? value.toExponential(1) : text
}

/** Whether a point is inside a convex polygon, whichever way round it goes. */
function inside(at: { x: number; y: number }, polygon: readonly { x: number; y: number }[]) {
  const signs = polygon.map((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    return Math.sign((b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x))
  })
  return signs.every((s) => s >= 0) || signs.every((s) => s <= 0)
}

export class TechScene implements ViewScene {
  readonly root = new Container3D()
  readonly centers = new Map<string, { x: number; y: number; z: number }>()
  onpress?: (id: string, event: Pointer3DEvent) => void
  #theme: Theme
  readonly #text: TechText
  readonly #boxes = new Map<string, TechBox>()
  #graph?: Graph
  #pins: ReadonlyMap<string, Hex> = new Map()
  #floors = new Map<string, number>()
  #hidden: ReadonlySet<number> = new Set()
  #chosen = new Set<string>()
  #hovered: { node?: string; zone?: string; link?: string } = {}
  #locked: Record<string, readonly string[]> = {}
  #signals: Record<string, NodeLive> = {}
  #edges: Edges = { nodes: new Map(), incoming: new Map(), outgoing: new Map() }
  readonly #links = new Map<string, { edge: GraphEdge; mesh: Mesh3D; points: Vec3[] }>()
  /** The points drawn, by node. */
  readonly #ports = new Map<string, TechPort[]>()
  readonly #portMeshes: Mesh3D[] = []
  #connecting = false
  /** The outlines of groups, one for each floor that a group is on. */
  readonly #outlines: { ids: string[]; floor: number; mesh: Mesh3D }[] = []
  /** The node that is being changed by hand: what plays does not write over it. */
  #holding?: string
  #dot?: Geometry3D

  constructor(renderer: Renderer, theme: Theme) {
    this.#theme = theme
    this.#text = new TechText(renderer)
  }

  #look(id: string, type: string): Look {
    const palette = this.#theme.palette(type)
    const lit = this.#chosen.has(id) ? this.#theme.selected : undefined
    return {
      line: lit ?? (this.#hovered.node === id ? palette.text : palette.ring),
      fill: palette.cap,
      text: palette.text,
    }
  }

  build(
    graph: Graph,
    pins: ReadonlyMap<string, Hex>,
    floors: ReadonlyMap<string, number> = new Map(),
  ) {
    this.#clear()
    this.#graph = graph
    this.#pins = pins
    for (const [id, floor] of floors) this.#floors.set(id, floor)
    const known = new Set(graph.nodes.map((n) => n.id))
    for (const id of this.#floors.keys()) if (!known.has(id)) this.#floors.delete(id)
    const placed = placeBoxes(graph, this.#floors)
    for (const node of graph.nodes) {
      const at = placed.get(node.id)
      if (!at) continue
      const size = sizeOf(node)
      const box = new TechBox(
        this.#text,
        at,
        size,
        { name: node.id, type: typeName(node.type) },
        this.#look(node.id, node.type),
      )
      const z = this.zOf(this.floorOf(node.id))
      box.group.position.z = z
      box.hit.on('pointerdown', (event: Pointer3DEvent) => this.onpress?.(node.id, event))
      this.root.addChild(box.group)
      this.#boxes.set(node.id, box)
      const { x, y } = box.group.position
      this.centers.set(node.id, { x, y, z })
    }
    this.#edges = edgesIn(graph)
    this.#drawLinks(graph)
    this.#drawPorts()
    this.#drawGroups(graph, placed)
    this.setHidden(this.#hidden)
    this.live(this.#signals, false)
  }

  /** A line round the boxes of each group, on each floor that it has boxes on. */
  #drawGroups(graph: Graph, placed: ReturnType<typeof placeBoxes>) {
    for (const { mesh } of this.#outlines) mesh.destroy()
    this.#outlines.length = 0
    for (const { ids } of namedGroupsOf(graph)) {
      for (const floor of new Set(ids.map((id) => this.floorOf(id)))) {
        const here = ids.filter((id) => placed.has(id) && this.floorOf(id) === floor)
        if (here.length < 2) continue
        const z = this.zOf(floor) - NODE.above
        const positions = outlineOf(
          here.map((id) => placed.get(id)!),
          Math.ceil(TECH.gap / 2),
        ).flatMap(([x1, y1, x2, y2]) => [
          x1 * TECH.row,
          -y1 * TECH.row,
          z,
          x2 * TECH.row,
          -y2 * TECH.row,
          z,
        ])
        const mesh = new Mesh3D({
          geometry: new Geometry3D({
            positions: new Float32Array(positions),
            indices: Uint16Array.from({ length: positions.length / 3 }, (_, i) => i),
            topology: 'line-list',
          }),
          material: new FlatMaterial({ baseColor: this.#theme.grid }),
        })
        this.root.addChild(mesh)
        this.#outlines.push({ ids: here, floor, mesh })
      }
    }
    this.#lightGroups()
  }

  /** A group is lit while one of its nodes is selected or under the pointer. */
  #lightGroups() {
    for (const { ids, mesh } of this.#outlines) {
      const lit = ids.some((id) => this.#chosen.has(id) || this.#hovered.node === id)
      mesh.material = new FlatMaterial({ baseColor: lit ? this.#theme.selected : this.#theme.grid })
    }
  }

  #sizeOf(id: string) {
    return sizeOf(this.#edges.nodes.get(id)!)
  }

  /** Where a port is in the world, whether it is drawn or not. */
  #place(id: string, port: string): Vec3 | undefined {
    const box = this.#boxes.get(id)
    const node = this.#edges.nodes.get(id)
    if (!box || !node) return
    const found = techPortsOf(node, this.#sizeOf(id), this.#edges, true).find((p) => p.id === port)
    return found && box.at(found.x, found.y)
  }

  /** A straight line for each link, from its output to its input. */
  #drawLinks(graph: Graph) {
    for (const { mesh } of this.#links.values()) mesh.destroy()
    this.#links.clear()
    for (const edge of graph.edges) {
      const { from, to } = endsOf(edge)
      const a = this.#place(edge.from, from)
      const b = this.#place(edge.to, to)
      if (!a || !b || edge.from === edge.to) continue
      const lift = 3 * NODE.above
      const points: Vec3[] = [
        [a[0], a[1], a[2] + lift],
        [b[0], b[1], b[2] + lift],
      ]
      const mesh = new Mesh3D({
        geometry: new Geometry3D({
          positions: new Float32Array(points.flat()),
          indices: new Uint16Array([0, 1]),
          topology: 'line-list',
        }),
        material: new FlatMaterial({ baseColor: this.#theme.link }),
      })
      this.root.addChild(mesh)
      this.#links.set(edge.id, { edge, mesh, points })
    }
  }

  /** The connection points that are seen: those of links, or all while a cable is drawn. */
  #drawPorts() {
    for (const mesh of this.#portMeshes) mesh.destroy()
    this.#portMeshes.length = 0
    this.#ports.clear()
    this.#dot ??= new Geometry3D(discData(0, 0, TECH.port * TECH.row, TECH.portSides))
    for (const [id, box] of this.#boxes) {
      const node = this.#edges.nodes.get(id)!
      const ports = techPortsOf(node, this.#sizeOf(id), this.#edges, this.#connecting)
      this.#ports.set(id, ports)
      for (const port of ports) {
        const [x, y, z] = box.at(port.x, port.y)
        const mesh = new Mesh3D({
          geometry: this.#dot,
          material: new FlatMaterial({
            baseColor: port.connected ? this.#theme.port : this.#theme.link,
          }),
        })
        mesh.position.set(x, y, z + 4 * NODE.above)
        mesh.visible = box.group.visible
        this.root.addChild(mesh)
        this.#portMeshes.push(mesh)
      }
    }
  }

  /** Every port a node could have, drawn or not: where a cable may start or end. */
  possiblePorts(id: string): readonly TechPort[] {
    const node = this.#edges.nodes.get(id)
    return node ? techPortsOf(node, this.#sizeOf(id), this.#edges, true) : []
  }

  /** Whether a node is on a floor that is seen. */
  shown(id: string) {
    return this.#boxes.has(id) && this.#seen(id)
  }

  /** Shows every connection point, or only those with a link. */
  setConnecting(on: boolean) {
    if (on === this.#connecting) return
    this.#connecting = on
    if (this.#graph) this.#drawPorts()
  }

  #clear() {
    for (const box of this.#boxes.values()) box.destroy()
    this.#boxes.clear()
    this.centers.clear()
    for (const { mesh } of this.#links.values()) mesh.destroy()
    this.#links.clear()
    for (const mesh of this.#portMeshes) mesh.destroy()
    this.#portMeshes.length = 0
    this.#ports.clear()
    for (const { mesh } of this.#outlines) mesh.destroy()
    this.#outlines.length = 0
  }

  /** Lets go of everything drawn: the view is not shown, and nothing is to be kept up to date. */
  release() {
    this.#clear()
    this.#graph = undefined
  }

  setTheme(theme: Theme) {
    this.#theme = theme
    if (this.#graph) this.build(this.#graph, this.#pins)
  }
  setLocked(locked: Record<string, readonly string[]>) {
    this.#locked = locked
  }
  setHidden(floors: ReadonlySet<number>) {
    this.#hidden = new Set(floors)
    for (const [id, box] of this.#boxes) box.group.visible = !this.#hidden.has(this.floorOf(id))
    for (const { edge, mesh } of this.#links.values())
      mesh.visible = this.#seen(edge.from) && this.#seen(edge.to)
    for (const { floor, mesh } of this.#outlines) mesh.visible = !this.#hidden.has(floor)
    if (this.#graph) this.#drawPorts()
  }
  #seen(id: string) {
    return !this.#hidden.has(this.floorOf(id))
  }
  setLabels() {}
  setFacingPorts() {}
  setOffers() {}
  mark(_state: Pick<ViewState, 'muted' | 'bypassed' | 'silenced' | 'soloed' | 'closed'>) {}

  show(selected: readonly string[]) {
    this.#chosen = new Set(selected)
    this.#restyle()
  }

  #restyle() {
    const types = new Map(this.#graph?.nodes.map((n) => [n.id, n.type]))
    for (const [id, box] of this.#boxes) box.setLine(this.#look(id, types.get(id)!).line)
    this.#lightGroups()
  }

  live(nodes: Record<string, NodeLive>, _playing: boolean) {
    this.#signals = nodes
    const types = new Map(this.#graph?.nodes.map((n) => [n.id, n.type]))
    for (const [id, box] of this.#boxes) {
      // what is being changed by hand is not written over
      if (id === this.#holding) continue
      const params = nodes[id]?.params
      const ink = this.#look(id, types.get(id)!).text
      for (const [i, row] of box.rows.entries()) {
        const value = params?.[row.name]?.value
        box.setRow(i, value === undefined ? '' : figure(value), ink)
      }
    }
    this.#text.prune(
      new Set([...this.#boxes.values()].flatMap((b) => b.keys()).filter((k) => k !== undefined)),
    )
  }

  tick() {}
  orient() {}

  floorOf(id: string) {
    return this.#floors.get(id) ?? 0
  }
  zOf(floor: number) {
    return floor * FLOORS.gap
  }

  get hoveredNode() {
    return this.#hovered.node
  }
  hover(next: { node?: string; zone?: string; link?: string }) {
    this.#hovered = next
    this.#restyle()
  }
  idOf(target: unknown) {
    for (const [id, box] of this.#boxes) if (box.hit === target) return id
  }
  isChosen(id: string) {
    return this.#chosen.has(id)
  }
  glow(_link: string): number | undefined {
    return undefined
  }
  *paths(): Iterable<[string, Vec3[]]> {
    for (const [id, { edge, points }] of this.#links)
      if (this.#seen(edge.from) && this.#seen(edge.to)) yield [id, points]
  }
  /** The node whose box is at a place of the screen, the closest to the camera. */
  nodeAt(
    at: { x: number; y: number },
    project: (point: Vec3) => { x: number; y: number } | undefined,
    camera: { x: number; y: number; z: number },
  ) {
    let found: string | undefined
    let closest = Infinity
    for (const [id, box] of this.#boxes) {
      if (!box.group.visible) continue
      const corners = box.corners().map(project)
      if (corners.some((c) => !c) || !inside(at, corners as { x: number; y: number }[])) continue
      const { x, y, z } = this.centers.get(id)!
      const far = Math.hypot(x - camera.x, y - camera.y, z - camera.z)
      if (far < closest) [found, closest] = [id, far]
    }
    return found
  }
  portsOf(id: string): readonly Pick<Port, 'id' | 'kind' | 'connected' | 'tip'>[] {
    return this.#ports.get(id) ?? []
  }
  portAt(id: string, port: string): Vec3 | undefined {
    return this.#place(id, port)
  }
  hit() {}
  heard() {}
  setValues() {}
  hold(id?: string) {
    this.#holding = id
  }

  /** The live values of a param: where it is, its limits. */
  paramOf(id: string, name: string) {
    return this.#signals[id]?.params[name]
  }

  /** The param whose line is at a place of the screen, on a node. */
  rowAt(
    id: string,
    at: { x: number; y: number },
    project: (point: Vec3) => { x: number; y: number } | undefined,
  ) {
    const box = this.#boxes.get(id)
    if (!box) return
    for (const [i, row] of box.rows.entries()) {
      const corners = box.rowCorners(i).map(project)
      if (!corners.some((c) => !c) && inside(at, corners as { x: number; y: number }[]))
        return row.name
    }
  }

  /** Writes the value of a param as it is chosen, before the code has it. */
  showValue(id: string, name: string, value: number) {
    const box = this.#boxes.get(id)
    const i = box?.rows.findIndex((r) => r.name === name) ?? -1
    if (box && i >= 0) box.setRow(i, figure(value))
  }

  /** Whether a param cannot be changed. */
  isLocked(id: string, name: string) {
    return this.#locked[id]?.includes(name) ?? false
  }
  refreshMidi() {}
  forget() {
    this.#signals = {}
  }
  /** The outlines of the groups, for tests. */
  get outlines() {
    return this.#outlines.map((o) => o.mesh)
  }
  /** What cannot be edited, for tests. */
  get locked() {
    return this.#locked
  }

  destroy() {
    this.#clear()
    this.#text.clear()
  }
}
