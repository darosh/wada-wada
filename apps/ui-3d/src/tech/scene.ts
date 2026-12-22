// The technical scene: every node a box on the row grid, with its params listed.
import { Container3D, type Pointer3DEvent } from '@pixi/3d'
import type { Graph, NodeLive } from '@wada-wada/graph'
import type { Renderer } from 'pixi.js'
import { FLOORS, TECH } from '../config.ts'
import type { Hex } from '../hex.ts'
import type { ViewState } from '../hud-text.ts'
import { typeName } from '../labels.ts'
import type { Vec3 } from '../line.ts'
import type { Port } from '../ports.ts'
import type { Theme } from '../theme.ts'
import type { ViewScene } from '../view-scene.ts'
import { TechBox, type Look } from './box.ts'
import { placeBoxes } from './layout.ts'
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
    this.setHidden(this.#hidden)
    this.live(this.#signals, false)
  }

  #clear() {
    for (const box of this.#boxes.values()) box.destroy()
    this.#boxes.clear()
    this.centers.clear()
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
  }

  live(nodes: Record<string, NodeLive>, _playing: boolean) {
    this.#signals = nodes
    const types = new Map(this.#graph?.nodes.map((n) => [n.id, n.type]))
    for (const [id, box] of this.#boxes) {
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
  *paths(): Iterable<[string, Vec3[]]> {}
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
  portsOf(_id: string): readonly Pick<Port, 'id' | 'kind' | 'connected' | 'tip'>[] {
    return []
  }
  portAt(_id: string, _port: string): Vec3 | undefined {
    return undefined
  }
  hit() {}
  heard() {}
  setValues() {}
  hold() {}
  refreshMidi() {}
  forget() {
    this.#signals = {}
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
