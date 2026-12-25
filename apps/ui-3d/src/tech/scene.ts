// The technical scene: every node a box on the row grid, with its params listed.
import { Container3D, FlatMaterial, Geometry3D, Mesh3D, type Pointer3DEvent } from '@pixi/3d'
import type { Graph, GraphEdge, GraphNode, NodeLive } from '@wada-wada/graph'
import type { Renderer } from 'pixi.js'
import { FLOORS, NODE, SEGMENTS, TECH, TIP } from '../config.ts'
import type { Hex } from '../hex.ts'
import type { ViewState } from '../hud-text.ts'
import { namedGroupsOf } from '../group.ts'
import { valueText } from '../nodes/worklet.ts'
import { typeName } from '../labels.ts'
import { spaced } from '../view-tags.ts'
import { glow, portShapes } from '../scene-shapes.ts'
import { shapeOf } from '../scene-node.ts'
import { curveBetween, type Vec3 } from '../line.ts'
import { edgesIn, endsOf, type Edges, type Port } from '../ports.ts'
import type { Theme } from '../theme.ts'
import type { ViewScene } from '../view-scene.ts'
import { joinExtents, type Extent } from '../frame-bounds.ts'
import { TechBox, type Look } from './box.ts'
import { boxLoop, dashed, lengthOf, loopsOf, rounded, smoothedSteps, type Point } from './group.ts'
import { placeBoxes, placeSteps } from './layout.ts'
import { finish, type Steps } from './steps.ts'
import { normalOf, outsideOf, techPortsOf, type Around, type TechPort } from './ports.ts'
import { saidOf, sizeOf, textLines } from './size.ts'
import { TechText } from './text.ts'

/** A number as a few characters, the most that a row keeps room for. */
export const figure = (value: number, meta?: NodeLive['params'][string]) => {
  // a choice by its name and a switch as on and off, as the parameter says what its values are
  if (meta?.type === 'choice' || meta?.type === 'boolean') {
    const named = valueText(value, { ...meta, type: meta.type })
    return named.length > TECH.valueChars ? `${named.slice(0, TECH.valueChars - 1)}…` : named
  }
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

/** How many rows from one line of the grid to the next, finest first. */
const GRID_STEPS = [1, 5, 25]

/** Lines from pairs of points in rows, y down, as a mesh on a floor. */
function linesOf(pairs: readonly (readonly [Point, Point])[], z: number, color: string) {
  const positions = pairs.flatMap(([a, b]) => [
    a[0] * TECH.row,
    -a[1] * TECH.row,
    z,
    b[0] * TECH.row,
    -b[1] * TECH.row,
    z,
  ])
  return new Mesh3D({
    geometry: new Geometry3D({
      positions: new Float32Array(positions),
      indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
      topology: 'line-list',
    }),
    material: new FlatMaterial({ baseColor: color }),
  })
}

/** Between two moves of the dashes of a selection, in ms. */
const MARCH_EVERY = 1000 / 30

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
  /** The node that the pointer is at: its outputs show, so a cable can be started. */
  #reaching?: string
  #gridOn = false
  /** The lines of the row grid, one mesh for each floor. */
  readonly #grids: { floor: number; step: number; mesh: Mesh3D }[] = []
  /** Which of the grids is drawn: every line, or every 5th, or every 25th. */
  #gridStep = 1
  #placed: ReturnType<typeof placeBoxes> = new Map()
  /** The dashed shape round each selected node. */
  readonly #marks = new Map<string, { mesh: Mesh3D; loop: Point[]; z: number }>()
  /** How far the dashes of the selection have moved, in dashes. */
  #march = 0
  /** Time that the dashes have not moved for, which they do only as often as they are drawn. */
  #marchWait = 0
  /** Counts what changed how it looks that no input tells of: a value written. */
  changes = 0
  /** The outlines of groups, one for each floor that a group is on. */
  readonly #outlines: { ids: string[]; floor: number; mesh: Mesh3D }[] = []
  /** The node that is being changed by hand: what plays does not write over it. */
  #holding?: string
  #shapes?: ReturnType<typeof portShapes>

  constructor(renderer: Renderer, theme: Theme) {
    this.#theme = theme
    this.#text = new TechText(renderer)
  }

  #look(id: string, type: string): Look {
    const palette = this.#theme.palette(type)
    return {
      line: this.#hovered.node === id ? palette.text : palette.ring,
      fill: palette.cap,
      text: palette.text,
    }
  }

  /** Builds the boxes and all that goes with them, at once. */
  build(
    graph: Graph,
    pins: ReadonlyMap<string, Hex>,
    floors: ReadonlyMap<string, number> = new Map(),
  ) {
    finish(this.buildSteps(graph, pins, floors))
  }

  /** The same, in steps: a picture can be drawn between two. */
  *buildSteps(
    graph: Graph,
    pins: ReadonlyMap<string, Hex>,
    floors: ReadonlyMap<string, number> = new Map(),
  ): Steps {
    this.#clear()
    this.#graph = graph
    this.#pins = pins
    for (const [id, floor] of floors) this.#floors.set(id, floor)
    const known = new Set(graph.nodes.map((n) => n.id))
    for (const id of this.#floors.keys()) if (!known.has(id)) this.#floors.delete(id)
    const placed = yield* placeSteps(graph)
    this.#placed = placed
    for (const node of graph.nodes) {
      yield
      const at = placed.get(node.id)
      if (!at) continue
      const size = sizeOf(node)
      const box = new TechBox(
        this.#text,
        at,
        size,
        { name: spaced(node.id), type: typeName(node.type) },
        this.#look(node.id, node.type),
      )
      this.#say(box, node)
      const z = this.zOf(this.floorOf(node.id))
      box.group.position.z = z
      box.hit.on('pointerdown', (event: Pointer3DEvent) => this.onpress?.(node.id, event))
      this.root.addChild(box.group)
      this.#boxes.set(node.id, box)
      const { x, y } = box.group.position
      this.centers.set(node.id, { x, y, z })
    }
    this.#edges = edgesIn(graph)
    yield* this.#drawLinks(graph)
    yield
    this.#drawPorts()
    yield* this.#drawGroups(graph, placed)
    this.#drawMarks()
    this.#drawGrid(placed)
    yield
    this.setHidden(this.#hidden)
    yield
    this.live(this.#signals, false)
  }

  #extent: Extent | undefined

  /** The world rectangle that the grids cover: the boxes with a few rows around. */
  get extent() {
    return this.#extent
  }

  /** The rows, as lines, behind the boxes of each floor: to see how they are aligned. */
  #drawGrid(placed: ReturnType<typeof placeBoxes>) {
    for (const { mesh } of this.#grids) mesh.destroy()
    this.#grids.length = 0
    const floors = new Map<number, { x1: number; y1: number; x2: number; y2: number }>()
    for (const [id, box] of placed) {
      const floor = this.floorOf(id)
      const found = floors.get(floor)
      const [x2, y2] = [box.x + box.width, box.y + box.height]
      floors.set(
        floor,
        found
          ? {
              x1: Math.min(found.x1, box.x),
              y1: Math.min(found.y1, box.y),
              x2: Math.max(found.x2, x2),
              y2: Math.max(found.y2, y2),
            }
          : { x1: box.x, y1: box.y, x2, y2 },
      )
    }
    this.#extent = undefined
    for (const [floor, b] of floors) {
      const [x1, y1, x2, y2] = [
        b.x1 - TECH.around,
        b.y1 - TECH.around,
        b.x2 + TECH.around,
        b.y2 + TECH.around,
      ]
      // the world is y up, the rows y down
      this.#extent = joinExtents(this.#extent, {
        x1: x1 * TECH.row,
        x2: x2 * TECH.row,
        y1: -y2 * TECH.row,
        y2: -y1 * TECH.row,
      })
      const z = this.zOf(floor) - 2 * NODE.above
      const r = TECH.row
      for (const step of GRID_STEPS) {
        // from the corner, every `step`, and the last one where the shape ends
        const along = (from: number, to: number) => {
          const at: number[] = []
          for (let n = from; n < to; n += step) at.push(n)
          return [...at, to]
        }
        const positions: number[] = []
        for (const x of along(x1, x2)) positions.push(x * r, -y1 * r, z, x * r, -y2 * r, z)
        for (const y of along(y1, y2)) positions.push(x1 * r, -y * r, z, x2 * r, -y * r, z)
        const mesh = new Mesh3D({
          geometry: new Geometry3D({
            positions: new Float32Array(positions),
            indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
            topology: 'line-list',
          }),
          material: new FlatMaterial({ baseColor: this.#theme.grid }),
        })
        this.root.addChild(mesh)
        this.#grids.push({ floor, step, mesh })
      }
    }
    this.#showGrids()
  }

  /** Tells the boxes what the state says about them. */
  refresh(now: ViewState) {
    this.setLocked(now.locked ?? {})
    this.setGrid(now.grid ?? false)
    this.show(now.selected)
    this.mark(now)
  }

  /** Shows the row grid, or not. */
  setGrid(on: boolean) {
    this.#gridOn = on
    this.#showGrids()
  }

  #showGrids() {
    for (const { floor, step, mesh } of this.#grids)
      mesh.visible = this.#gridOn && step === this.#gridStep && !this.#hidden.has(floor)
  }

  /**
   * Tells how many pixels a row is on screen. Lines closer than `TECH.cell` pixels are
   * not drawn: every 5th is, or every 25th, as many as it takes.
   */
  setGridScale(pixels: number | undefined) {
    const step = GRID_STEPS.find((n) => n * (pixels ?? Infinity) >= TECH.cell) ?? GRID_STEPS.at(-1)!
    if (step === this.#gridStep) return
    this.#gridStep = step
    this.#showGrids()
  }

  /**
   * How many pixels a row is on screen, across and up, the smaller: near the middle of the boxes,
   * on the plane at the height `z`, which is that of the first box if it is not told. The camera is
   * the same distance from the plane that it looks at on every floor.
   */
  pixelsPerRow(project: (point: Vec3) => { x: number; y: number } | undefined, z?: number) {
    const all = [...this.centers.values()]
    if (!all.length) return
    const x = all.reduce((sum, c) => sum + c.x, 0) / all.length
    const y = all.reduce((sum, c) => sum + c.y, 0) / all.length
    const plane = z ?? all[0]!.z
    const [o, right, up] = [
      project([x, y, plane]),
      project([x + TECH.row, y, plane]),
      project([x, y + TECH.row, plane]),
    ]
    if (!o || !right || !up) return
    return Math.min(Math.hypot(right.x - o.x, right.y - o.y), Math.hypot(up.x - o.x, up.y - o.y))
  }

  /** A dashed line round the boxes of each group, on each floor that it has boxes on. */
  *#drawGroups(graph: Graph, placed: ReturnType<typeof placeBoxes>): Steps {
    for (const { mesh } of this.#outlines) mesh.destroy()
    this.#outlines.length = 0
    for (const { ids } of namedGroupsOf(graph)) {
      for (const floor of new Set(ids.map((id) => this.floorOf(id)))) {
        yield
        const here = ids.filter((id) => placed.has(id) && this.floorOf(id) === floor)
        if (here.length < 2) continue
        const others = [...placed].filter(
          ([id]) => !here.includes(id) && this.floorOf(id) === floor,
        )
        const shape = yield* smoothedSteps(
          here.map((id) => placed.get(id)!),
          TECH.groupPad,
          TECH.dent,
          others.map(([, b]) => b),
        )
        const loops = loopsOf(shape, 0)
        const pairs = loops.flatMap((loop) =>
          dashed(rounded(loop, TECH.groupRound, 6, TECH.inner), TECH.dash, TECH.dashGap),
        )
        const mesh = linesOf(pairs, this.zOf(floor) - NODE.above, this.#theme.grid)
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

  /** Half a row off each selected box, dashed, with round corners. */
  #drawMarks() {
    for (const { mesh } of this.#marks.values()) mesh.destroy()
    this.#marks.clear()
    for (const id of this.#chosen) {
      const at = this.#placed.get(id)
      if (!at) continue
      const loop = rounded(boxLoop(at, TECH.mark), TECH.mark)
      const z = this.zOf(this.floorOf(id)) + NODE.above
      const mesh = linesOf(this.#dashes(loop), z, this.#theme.selected)
      mesh.visible = this.#seen(id)
      this.root.addChild(mesh)
      this.#marks.set(id, { mesh, loop, z })
    }
  }

  /** The dashes of a selection, as many as fit the line exactly, moved on by the march. */
  #dashes(loop: Point[]) {
    const period = TECH.markDash + TECH.markGap
    const fit = lengthOf(loop) / Math.max(1, Math.round(lengthOf(loop) / period))
    const scale = fit / period
    return dashed(loop, TECH.markDash * scale, TECH.markGap * scale, this.#march * fit)
  }

  #sizeOf(id: string) {
    return sizeOf(this.#edges.nodes.get(id)!)
  }

  #around(id: string): Around | undefined {
    const own = this.#placed.get(id)
    return own && { own, of: (other) => this.#placed.get(other) }
  }

  /** Where a port is in the world, touching the box from outside, and the way it faces. */
  #pointOf(id: string, port: TechPort): { at: Vec3; out: Vec3 } | undefined {
    const box = this.#boxes.get(id)
    if (!box) return
    const [x, y, z] = box.at(port.x, port.y)
    const [nx, ny] = normalOf(port.side)
    const reach = outsideOf(port)
    return { at: [x + nx * reach, y + ny * reach, z], out: [nx, ny, 0] }
  }

  /** Where a port is in the world, whether it is drawn or not. */
  #place(id: string, port: string) {
    const node = this.#edges.nodes.get(id)
    if (!node) return
    const ports = techPortsOf(node, this.#sizeOf(id), this.#edges, true, this.#around(id))
    const found = ports.find((p) => p.id === port)
    return found && this.#pointOf(id, found)
  }

  /** A curve for each link, from its output to its input, leaving both sides square. */
  *#drawLinks(graph: Graph): Steps {
    for (const { mesh } of this.#links.values()) mesh.destroy()
    this.#links.clear()
    for (const [i, edge] of graph.edges.entries()) {
      if (i % 8 === 0) yield
      const { from, to } = endsOf(edge)
      const a = this.#place(edge.from, from)
      const b = this.#place(edge.to, to)
      if (!a || !b || edge.from === edge.to) continue
      const lift = 3 * NODE.above
      const points = curveBetween(a.at, a.out, b.at, b.out, SEGMENTS.link).map(
        ([x, y, z]): Vec3 => [x, y, z + lift],
      )
      const positions = points.flatMap((p, i) => (i ? [...points[i - 1]!, ...p] : []))
      const mesh = new Mesh3D({
        geometry: new Geometry3D({
          positions: new Float32Array(positions),
          indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
          topology: 'line-list',
        }),
        material: new FlatMaterial({ baseColor: this.#theme.link }),
      })
      this.root.addChild(mesh)
      this.#links.set(edge.id, { edge, mesh, points })
    }
  }

  /** The connection points that are seen: those of links, or all while a cable is drawn. Shaped as in the honeycomb. */
  #drawPorts() {
    for (const mesh of this.#portMeshes) mesh.destroy()
    this.#portMeshes.length = 0
    this.#ports.clear()
    this.#shapes ??= portShapes()
    const used = glow(this.#theme.port, 0.35)
    const offered = glow(this.#theme.link, 0.15)
    for (const [id, box] of this.#boxes) {
      const node = this.#edges.nodes.get(id)!
      const ports = techPortsOf(
        node,
        this.#sizeOf(id),
        this.#edges,
        this.#connecting,
        this.#around(id),
        id === this.#reaching,
      )
      this.#ports.set(id, ports)
      for (const port of ports) {
        const [x, y, z] = this.#pointOf(id, port)!.at
        const mesh = new Mesh3D({
          geometry: this.#shapes[shapeOf(port)].solid,
          material: port.connected ? used : offered,
        })
        mesh.position.set(x, y, z + 4 * NODE.above)
        if (port.tip) mesh.scale.set(TIP.link, TIP.link, 1)
        mesh.visible = box.group.visible
        this.root.addChild(mesh)
        this.#portMeshes.push(mesh)
      }
    }
  }

  /** Every port a node could have, drawn or not: where a cable may start or end. */
  possiblePorts(id: string): readonly TechPort[] {
    const node = this.#edges.nodes.get(id)
    return node ? techPortsOf(node, this.#sizeOf(id), this.#edges, true, this.#around(id)) : []
  }

  /** Whether a node is on a floor that is seen. */
  shown(id: string) {
    return this.#boxes.has(id) && this.#seen(id)
  }

  /** Shows the outputs of a node that the pointer is at, or of none. */
  reach(id: string | undefined) {
    if (id === this.#reaching) return
    this.#reaching = id
    if (this.#graph) this.#drawPorts()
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
    for (const { mesh } of this.#marks.values()) mesh.destroy()
    this.#marks.clear()
    for (const { mesh } of this.#grids) mesh.destroy()
    this.#grids.length = 0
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
    for (const [id, { mesh }] of this.#marks) mesh.visible = this.#seen(id)
    this.#showGrids()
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
    const same =
      selected.length === this.#chosen.size && selected.every((id) => this.#chosen.has(id))
    this.#chosen = new Set(selected)
    if (!same) this.#drawMarks()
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
      // a text is written by `refreshMidi`, from the graph
      if (box.texty) continue
      const params = nodes[id]?.params
      const ink = this.#look(id, types.get(id)!).text
      for (const [i, row] of box.rows.entries()) {
        const value = params?.[row.name]?.value
        if (box.setRow(i, value === undefined ? '' : figure(value, params?.[row.name]), ink))
          this.changes++
      }
    }
    this.#text.prune(
      new Set([...this.#boxes.values()].flatMap((b) => b.keys()).filter((k) => k !== undefined)),
    )
  }

  /** Whether the dashes of a selection move, which is slow enough to be drawn less often. */
  busy() {
    return this.#marks.size > 0
  }

  tick(ms = 0) {
    if (!this.#marks.size) return
    // a mesh is made again for each move: not for more than are drawn
    this.#marchWait += ms
    if (this.#marchWait < MARCH_EVERY) return
    ms = this.#marchWait
    this.#marchWait = 0
    this.#march = (((this.#march + (ms / 1000) * TECH.markSpeed) % 1) + 1) % 1
    for (const [id, mark] of this.#marks) {
      const fresh = linesOf(this.#dashes(mark.loop), mark.z, this.#theme.selected)
      fresh.visible = this.#seen(id)
      this.root.addChild(fresh)
      mark.mesh.destroy()
      mark.mesh = fresh
    }
  }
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
    return this.#place(id, port)?.at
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
    if (box && i >= 0) box.setRow(i, figure(value, this.#signals[id]?.params[name]))
  }

  /** Whether a param cannot be changed. */
  isLocked(id: string, name: string) {
    return this.#locked[id]?.includes(name) ?? false
  }
  /** Writes what a tip or an info says on its box. */
  #say(box: TechBox, node: GraphNode) {
    const said = saidOf(node)
    if (said === undefined) return false
    return box.setText(textLines(said, TECH.textChars, TECH.textRows))
  }

  /** The text of the tips and infos follows the graph: an info says something new many times a second. */
  refreshMidi({ nodes }: Graph) {
    for (const node of nodes) {
      const box = this.#boxes.get(node.id)
      if (box && this.#say(box, node)) this.changes++
    }
  }
  forget() {
    this.#signals = {}
  }
  /** The grid meshes, for tests. */
  get grids() {
    return this.#grids.map((g) => g.mesh)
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
