// The nodes and links of the graph as 3D objects.
import {
  Box,
  Container3D,
  FlatMaterial,
  Geometry3D,
  Material3D,
  Mesh3D,
  Sphere,
  SphereGeometry,
  Sprite3D,
  Vector3,
  type Pointer3DEvent,
} from '@pixi/3d'
import type { Graph, GraphEdge, GraphNode, NodeLive } from '@wada-wada/graph'
import {
  CanvasTextMetrics,
  Color,
  Container,
  Rectangle,
  Text,
  TextStyle,
  type Renderer,
  type Texture,
} from 'pixi.js'
import { cellKey, type Hex, toWorld } from './hex.ts'
import { labelOf } from './labels.ts'
import { cellsOf, centerOf, widthOf } from './footprint.ts'
import { layoutGraph, pinned } from './layout.ts'
import { basis, type Basis } from './basis.ts'
import {
  BALL,
  FLOORS,
  GRID,
  LABEL,
  LINK,
  MIX,
  MOTION,
  NODE,
  PORT,
  RING,
  SEGMENTS,
  TIP,
} from './config.ts'
import { Glide } from './ease.ts'
import {
  type Edges,
  edgesAt,
  edgesIn,
  endsOf,
  linkEnd,
  placeOf,
  portsOf,
  reachOf,
  type Port,
} from './ports.ts'
import { pathBetween, REACH, shifted, type End } from './route.ts'
import { CHANNELS } from './nodes/channels.ts'
import { iconOf } from './nodes/icons.ts'
import { MEMBERS } from './nodes/composite.ts'
import { kindOf } from './nodes/index.ts'
import { DEFAULT as KEYBOARD, keyAt } from './nodes/keyboard.ts'
import { WINDOW as MONITORED, type Played } from './nodes/monitor.ts'
import { onPad } from './nodes/pad.ts'
import { lettering, TIP_BOX, TIP_PIXELS } from './nodes/tip.ts'
import type { NodeKind } from './nodes/kind.ts'
import type { Shape } from './nodes/shape.ts'
import { level, smooth } from './signal.ts'
import { dashesOf, discData, extrudeData, lineData, puckData, type Point } from './solid.ts'
import type { ViewState } from './hud-text.ts'
import type { Palette, Theme } from './theme.ts'
import {
  curveBetween,
  edgesOf,
  linkCurve,
  linkPieces,
  ribbonOf,
  ringDashes,
  type Vec3,
} from './line.ts'

/** How bright a link is without a signal, and what a full one adds. */
const DIM = 0.15
const BRIGHT = 1.5
/** How much of its colour a link has by itself: the rest comes with the signal. */
const OWN = 0.4
/** The least that a link under the pointer glows. */
const HOVER = 0.5

/** The look of one link. Darker than its colour, so that the glow can be told. */
const linkMaterial = (color: string) =>
  new Material3D({
    baseColor: new Color(color).multiply([OWN, OWN, OWN]).toNumber(),
    roughness: 0.5,
    metallic: 0,
    emissive: { color, strength: DIM },
  })

const glow = (color: string, strength: number) =>
  new Material3D({
    baseColor: color,
    roughness: 0.5,
    metallic: 0,
    emissive: { color, strength },
  })

const shell = (color: string, alpha: number, emissive = 0) =>
  new Material3D({
    baseColor: color,
    roughness: 0.2,
    metallic: 0,
    alphaMode: 'blend',
    alpha,
    emissive: { color, strength: emissive },
  })

/** The same shape as lines. */
const wireOf = (positions: Float32Array, triangles: ArrayLike<number>) =>
  new Geometry3D({ positions, indices: edgesOf(triangles), topology: 'line-list' })

const wired = (geometry: Geometry3D) => wireOf(geometry.positions as Float32Array, geometry.indices)

const line = (color: string) => new FlatMaterial({ baseColor: color })

/** A mesh in both ways of drawing it. */
interface Part {
  mesh: Mesh3D
  solid: { geometry: Geometry3D; material: Material3D | FlatMaterial }
  wire: { geometry: Geometry3D; material: FlatMaterial }
}

/** The body of a node this wide, which many share. */
function bodyOf(width: number) {
  const half = centerOf({ q: 0, r: 0 }, width).x
  const { cap, rim } = puckData(half, NODE.radius, NODE.depth, NODE.bevel, SEGMENTS.body)
  const coarse = puckData(half, NODE.radius, NODE.depth, NODE.bevel, SEGMENTS.bodyWire)
  // a dash is as long as a piece of the wire, and as round as the solid rim
  const run = SEGMENTS.body / SEGMENTS.bodyWire
  return {
    cap: new Geometry3D(cap),
    rim: new Geometry3D(rim),
    capWire: wireOf(coarse.cap.positions, coarse.cap.indices),
    rimWire: wireOf(coarse.rim.positions, coarse.rim.indices),
    rimDashed: new Geometry3D({ ...rim, indices: dashesOf(rim.indices, SEGMENTS.body, run) }),
    rimDashedWire: wireOf(coarse.rim.positions, dashesOf(coarse.rim.indices, SEGMENTS.bodyWire, 1)),
  }
}

/** An extrusion in both ways of drawing it. */
const extruded = (data: ReturnType<typeof extrudeData>) => ({
  solid: new Geometry3D({ ...data, quantizeNormals: false }),
  wire: wireOf(data.positions, data.indices),
})

const circle = (radius: number) =>
  Array.from({ length: PORT.sides }, (_, i): Point => {
    const angle = (2 * Math.PI * i) / PORT.sides
    return [radius * Math.cos(angle), radius * Math.sin(angle)]
  })

/** The shape of each kind of connection point, which many share. */
function portShapes() {
  // pointing along x
  const arrow: Point[] = [
    [PORT.arrowLong / 2, 0],
    [-PORT.arrowLong / 2, PORT.arrowWide / 2],
    [-PORT.arrowLong / 2, -PORT.arrowWide / 2],
  ]
  return {
    out: extruded(extrudeData(circle(PORT.column), PORT.depth)),
    in: extruded(extrudeData(circle(PORT.ring), PORT.depth, PORT.hole)),
    param: extruded(extrudeData(arrow, PORT.depth)),
  }
}

/** A shape of a picture as drawn. */
interface Drawn extends Part {
  wire: { geometry: Geometry3D; material: FlatMaterial }
  solid: { geometry: Geometry3D; material: FlatMaterial }
}

/** The shapes that many meshes share. */
function geometries() {
  // fewer segments, so that the lines can be told apart
  const coarse = new SphereGeometry({
    radius: BALL.radius,
    widthSegments: SEGMENTS.ballWire,
    heightSegments: SEGMENTS.ballWireRows,
  })
  const ballWire = wired(coarse)
  coarse.destroy(true)
  return { ball: new SphereGeometry({ radius: BALL.radius }), ballWire }
}

/** A ball stretched by `half` to each side, along x: one volume for the cells of a wide node. */
function capsuleOf(half: number) {
  const make = (geometry: SphereGeometry) => {
    const positions = Float32Array.from(geometry.positions as Float32Array)
    for (let i = 0; i < positions.length; i += 3) positions[i] += Math.sign(positions[i]!) * half
    return new Geometry3D({
      positions,
      normals: geometry.normals as Float32Array,
      indices: geometry.indices as Uint16Array,
    })
  }
  const fine = new SphereGeometry({ radius: BALL.radius })
  const coarse = new SphereGeometry({
    radius: BALL.radius,
    widthSegments: SEGMENTS.ballWire,
    heightSegments: SEGMENTS.ballWireRows,
  })
  const [solid, wire] = [make(fine), make(coarse)]
  const wireGeometry = wired(wire)
  fine.destroy(true)
  coarse.destroy(true)
  wire.destroy(true)
  return { solid, wire: wireGeometry }
}

/** The looks that many meshes share, in the colours of a theme. */
function materials(theme: Theme) {
  return {
    portLine: line(theme.port),
    linkLine: line(theme.link),
    chosenLine: line(theme.selected),
    destinationLine: line(theme.palette('AudioDestinationNode').ring),
    destination: shell(theme.palette('AudioDestinationNode').ball, 0.3),
    port: glow(theme.port, 0.35),
    chosenLink: glow(theme.selected, 1),
  }
}

const flatOf = ({ positions, indices }: ReturnType<typeof discData>) =>
  new Geometry3D({ positions, indices })

/** What goes over a muted node, in discs: a veil over its picture, and an X to its rim. */
function markShapes() {
  const end = (MIX.radius / NODE.radius) * Math.SQRT1_2
  return {
    veil: flatOf(discData(0, 0, 1, SEGMENTS.body)),
    cross: [1, -1].map((side) =>
      flatOf(
        lineData(
          [
            [-end, -end * side],
            [end, end * side],
          ],
          MIX.stroke,
        ),
      ),
    ),
  }
}

/** A node: everything of it moves with `group`, and `face` turns to the camera. */
interface Node {
  type: string
  group: Container3D
  face: Container3D
  /** What is clicked and dragged. It is there also while the ball is not drawn. */
  hit: Container3D
  /** The front and the rim of its body. */
  body: Part[]
  /** The name, of a node that shows no picture. */
  label?: Sprite3D
  /** The text of a tip, and the texture it was drawn as. */
  said?: { sprite: Sprite3D; key: string }
  /** The picture of what the node does, by the key of each shape. */
  picture: Map<string, Drawn>
  /** What the picture was drawn from. */
  drawn?: string
  /** On the front of the body, measured in discs. */
  front: Container3D
  /** Its rim is dashed and turns: it is soloed. */
  dashed?: boolean
  /** The veil of a muted or silenced node, with the X of a muted one. */
  marks?: { of: 'muted' | 'silenced'; meshes: Mesh3D[] }
  /** The volume of the node: one ball, or one capsule over all its cells. */
  balls: Part[]
  /** How many cells it takes. */
  width: number
  /** The dashed outline, of a selected node or one under the pointer. */
  ring: Mesh3D
  /** Where its dashes have moved to. */
  phase: number
  /** By port id. */
  ports: Map<string, Part>
}

interface Link {
  edge: GraphEdge
  mesh: Mesh3D
  part?: Part
  /** Its own, as each link glows with its own signal. */
  material: Material3D
  /** How strongly it glows now, 0 to 1. */
  level: number
  /** The path as it is with the camera head on. */
  flat: Vec3[]
  /** It goes around nodes in the way. */
  routed: boolean
  /** The path as drawn. */
  points: Vec3[]
  ends?: [End, End]
  /**
   * How the path was routed: for which ends, in which state of the nodes in the way
   * (`at`), how long it is and where it runs from and to.
   */
  route?: { ends: string; at: number; length: number; a: Vec3; b: Vec3 }
}

type Position = { x: number; y: number; z: number }

/** What a path was made for, as text: where its two ends are and where they face. */
const endsKey = (a: End, b: End) => [...a.at, a.angle, ...b.at, b.angle].join(',')

function lengthOf(points: Vec3[]) {
  let sum = 0
  for (let i = 1; i < points.length; i++) sum += Math.hypot(...minus(points[i]!, points[i - 1]!))
  return sum
}

/** The most that a frame spends on routing links whose way changed, in ms. */
const ROUTE_BUDGET = 4

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** How far along an axis a place in the plane is. */
const along = (x: number, y: number, [a, b]: Vec3) => x * a + y * b

export class Scene {
  readonly root = new Container3D()
  #renderer: Renderer
  #shapes = geometries()
  /** The capsules of wide nodes, by half length. */
  #capsules = new Map<number, ReturnType<typeof capsuleOf>>()
  #capsule(half: number) {
    let found = this.#capsules.get(half)
    if (!found) this.#capsules.set(half, (found = capsuleOf(half)))
    return found
  }
  #theme: Theme
  /** The next build draws with another theme. */
  #next?: Theme
  #looks: ReturnType<typeof materials>
  /** Of the balls, by colour: a theme can give each type its own. */
  #shells = new Map<string, { solid: Material3D; wire: FlatMaterial }>()
  #labels = new Map<string, Texture>()
  /** The looks of bodies and pictures, by colour. */
  #flats = new Map<string, FlatMaterial>()
  #rims = new Map<string, Material3D>()
  #lines = new Map<string, FlatMaterial>()
  #bodies = new Map<number, ReturnType<typeof bodyOf>>()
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
  #facingPorts = false
  /** Parameters that nothing is connected to, shown as inputs for a node: to be wired to. */
  #offers: ReadonlyMap<string, readonly string[]> = new Map()
  #portShapes = portShapes()
  #markShapes = markShapes()
  /** Links that mute or solo closed. */
  #closed = new Set<string>()
  /** Dashes of the rims of soloed nodes that have passed. */
  #spin = 0
  /** Of the veils, by colour. */
  #veils = new Map<string, FlatMaterial>()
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
  /** The cells that nodes stand in on the grid, and so are in the way of links: not those that are off it. */
  #way = new Map<string, { x: number; y: number }>()
  #wayList: { x: number; y: number }[] = []
  #wayDirty = true
  /** How often the cells in the way changed, and which cells did in each change, until all links took notice. */
  #version = 0
  #revised = -1
  #changes: { version: number; cells: { x: number; y: number }[] }[] = []
  /** Links whose path may not be the shortest since the cells in the way changed: routed a few in a frame. */
  #stale = new Set<string>()
  /** How long a route took lately, in ms. */
  #routeMs = 2
  /** How many cells each node takes. */
  #widths = new Map<string, number>()
  /** Where each node is, and its anchor: the leftmost cell it takes. */
  readonly centers = new Map<string, Position>()
  readonly cells = new Map<string, Hex>()
  /** A button went down on a node. */
  onpress?: (id: string, event: Pointer3DEvent) => void

  constructor(renderer: Renderer, theme: Theme) {
    this.#renderer = renderer
    this.#theme = theme
    this.#looks = materials(theme)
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
    this.#next = theme
  }

  /** Drops what is coloured. Nothing must be drawn with it any more. */
  #dropLooks() {
    for (const texture of this.#labels.values()) texture.destroy(true)
    this.#labels.clear()
    for (const looks of [this.#flats, this.#rims, this.#lines, this.#veils]) {
      for (const material of looks.values()) material.destroy()
      looks.clear()
    }
    for (const { solid, wire } of this.#shells.values()) {
      solid.destroy()
      wire.destroy()
    }
    this.#shells.clear()
    for (const material of Object.values(this.#looks)) material.destroy()
  }

  #shell(color: string) {
    let found = this.#shells.get(color)
    if (!found) {
      found = { solid: shell(color, 0.26), wire: line(color) }
      this.#shells.set(color, found)
    }
    return found
  }

  /** A material for a colour, made once. */
  #look<T>(kept: Map<string, T>, color: string, make: (color: string) => T) {
    let found = kept.get(color)
    if (!found) kept.set(color, (found = make(color)))
    return found
  }

  #flat(color: string) {
    return this.#look(this.#flats, color, (c) => new FlatMaterial({ baseColor: c }))
  }

  #line(color: string) {
    return this.#look(this.#lines, color, line)
  }

  /** The letters of a name, drawn once for each. */
  #label(text: string, fill: string) {
    const key = `${text} ${fill}`
    let texture = this.#labels.get(key)
    if (texture) return texture
    const tag = new Container()
    const letters = new Text({
      text,
      style: {
        fontFamily: LABEL.fontFamily,
        letterSpacing: LABEL.letterSpacing,
        fontSize: text.length > 4 ? LABEL.longFont : LABEL.font,
        fontWeight: LABEL.fontWeight,
        fill,
      },
    })
    // too wide for the disc: smaller letters, and then fewer of them with an ellipsis
    while (letters.width > LABEL.width && Number(letters.style.fontSize) > LABEL.minFont)
      letters.style.fontSize = Math.max(LABEL.minFont, Number(letters.style.fontSize) - 2)
    for (let n = text.length; letters.width > LABEL.width && n > 1;) {
      letters.text = `${text.slice(0, --n).trimEnd()}…`
    }
    letters.anchor.set(0.5)
    letters.position.set(LABEL.texture / 2, LABEL.texture / 2)
    tag.addChild(letters)
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, LABEL.texture, LABEL.texture),
      antialias: true,
    })
    tag.destroy({ children: true })
    this.#labels.set(key, texture)
    return texture
  }

  /** The text of a tip, in the rectangle between two sides of its cell, drawn once for each. */
  #said(text: string, fill: string) {
    const key = `tip\n${fill}\n${text}`
    let texture = this.#labels.get(key)
    if (texture) return { key, texture }
    const style = (fontSize: number) => ({
      fontFamily: LABEL.fontFamily,
      fontWeight: '500' as const,
      fontSize,
      fill,
    })
    const { size, lines } = lettering(
      text,
      (line, fontSize) => CanvasTextMetrics.measureText(line, new TextStyle(style(fontSize))).width,
    )
    const tag = new Container()
    const letters = new Text({
      text: lines.join('\n'),
      style: { ...style(size), align: 'center', lineHeight: size * TIP.leading },
    })
    letters.anchor.set(0.5)
    letters.position.set(TIP_PIXELS.width / 2, TIP_PIXELS.height / 2)
    tag.addChild(letters)
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, TIP_PIXELS.width, TIP_PIXELS.height),
      antialias: true,
    })
    tag.destroy({ children: true })
    this.#labels.set(key, texture)
    return { key, texture }
  }

  /** Puts the text on a tip, and lets go of the textures of texts that no tip has now. */
  #say(node: Node, text: string) {
    const { key, texture } = this.#said(text, this.#theme.palette(node.type).text)
    if (node.said?.key === key) return
    if (node.said) node.said.sprite.texture = texture
    else {
      const sprite = new Sprite3D({
        texture,
        width: TIP_BOX.width,
        height: TIP_BOX.height,
        position: { x: 0, y: 0, z: NODE.above },
        alphaMode: 'mask',
        billboardMode: 'none',
      })
      node.face.addChild(sprite)
      node.said = { sprite, key }
    }
    node.said.key = key
    const wanted = new Set([...this.#nodes.values()].map((n) => n.said?.key))
    for (const [key, texture] of this.#labels)
      if (key.startsWith('tip\n') && !wanted.has(key)) {
        texture.destroy(true)
        this.#labels.delete(key)
      }
  }

  /** The front and the rim of the body of a node, with a rim of this colour. */
  #body(width: number, { ring: color, cap }: Palette): Part[] {
    let shapes = this.#bodies.get(width)
    if (!shapes) this.#bodies.set(width, (shapes = bodyOf(width)))
    const rim = this.#look(this.#rims, color, (c) => glow(c, 0.35))
    return [
      { geometry: shapes.cap, wire: shapes.capWire, material: this.#flat(cap) },
      { geometry: shapes.rim, wire: shapes.rimWire, material: rim },
    ].map(({ geometry, wire, material }) => ({
      mesh: new Mesh3D({ geometry, material }),
      solid: { geometry, material },
      wire: { geometry: wire, material: this.#line(color) },
    }))
  }

  /** Gives a part the shape and look of the way of drawing, or the look of a selected one. */
  #apply(part: Part, highlight?: Material3D) {
    const wireframe = this.#wireframe
    const { geometry, material } = wireframe ? part.wire : part.solid
    part.mesh.geometry = geometry
    part.mesh.material = highlight ? (wireframe ? this.#looks.chosenLine : highlight) : material
  }

  /** Puts these shapes on the front of a node, in place of what was there. */
  #sketch(node: Node, shapes: Shape[]) {
    const kept = new Map<string, Drawn>()
    for (const { key, color, layer, positions, indices } of shapes) {
      let part = node.picture.get(key)
      // the same number of points: only move them
      if (part && part.solid.geometry.positions.length === positions.length) {
        part.solid.geometry.positions = positions
        part.wire.geometry.positions = positions
      } else {
        if (part) this.#erase(part)
        const geometry = new Geometry3D({ positions, indices, dynamic: true })
        const wire = new Geometry3D({
          positions,
          indices: edgesOf(indices),
          topology: 'line-list',
          dynamic: true,
        })
        const mesh = new Mesh3D({ geometry, material: this.#flat(color) })
        node.front.addChild(mesh)
        part = {
          mesh,
          solid: { geometry, material: this.#flat(color) },
          wire: { geometry: wire, material: this.#line(color) },
        }
      }
      part.mesh.position.set(0, 0, (layer * NODE.layer) / NODE.radius)
      part.solid.material = this.#flat(color)
      part.wire.material = this.#line(color)
      this.#apply(part)
      kept.set(key, part)
    }
    for (const [key, part] of node.picture) if (!kept.has(key)) this.#erase(part)
    node.picture = kept
  }

  #erase({ mesh, solid, wire }: Drawn) {
    mesh.destroy()
    solid.geometry.destroy(true)
    wire.geometry.destroy(true)
  }

  #port(port: Port): Part {
    const { port: material, portLine } = this.#looks
    const { solid: geometry, wire } = this.#portShapes[port.kind]
    const place = placeOf(port.kind)
    const mesh = new Mesh3D({
      geometry,
      material,
      position: { x: place * Math.cos(port.angle), y: place * Math.sin(port.angle), z: 0 },
    })
    return {
      mesh,
      solid: { geometry, material },
      wire: { geometry: wire, material: portLine },
    }
  }

  #node(id: string, type: string) {
    const shapes = this.#shapes
    const looks = this.#looks
    const destination = type === 'AudioDestinationNode'
    const palette = this.#theme.palette(type)
    const skin = destination
      ? { solid: looks.destination, wire: looks.destinationLine }
      : this.#shell(palette.ball)
    const width = this.widthOf(id)
    /** From the middle of the node to that of its first and last cell. */
    const half = centerOf({ q: 0, r: 0 }, width).x
    // not the balls: picking skips what is not visible
    const hit = new Container3D({ eventMode: 'static' })
    // a tip has no ball: all of the rectangle between two sides of its cell is its own
    const tip = type === 'Tip'
    const reach = (GRID.cell * Math.sqrt(3)) / 2
    hit.hitVolume = tip
      ? new Box(
          new Vector3(-reach, -GRID.cell / 2, -NODE.depth),
          new Vector3(reach, GRID.cell / 2, NODE.depth),
        )
      : width > 1
        ? new Box(
            new Vector3(-half - BALL.radius, -BALL.radius, -BALL.radius),
            new Vector3(half + BALL.radius, BALL.radius, BALL.radius),
          )
        : new Sphere(new Vector3(0, 0, 0), BALL.radius)
    hit.on('pointerdown', (event: Pointer3DEvent) => this.onpress?.(id, event))
    const group = new Container3D()
    const face = new Container3D()
    const glide = this.#facing.get(id) ?? new Glide(this.#faces(id) ? 1 : 0)
    this.#facing.set(id, glide)
    const [fx, fy, fz, fw] = this.#turnOf(glide.value)
    face.quaternion.set(fx, fy, fz, fw)
    const body = tip ? [] : this.#body(width, palette)
    const front = new Container3D({
      position: { x: 0, y: 0, z: NODE.depth / 2 + NODE.above },
      scale: { x: NODE.radius, y: NODE.radius, z: NODE.radius },
    })
    face.addChild(hit, ...body.map((part) => part.mesh), front)
    // a wide node shows its keys, any other its sign, or else its name until it has a
    // picture
    let label: Sprite3D | undefined
    const icon = iconOf(type, this.#theme)
    if (width === 1 && !icon && !tip) {
      label = new Sprite3D({
        texture: this.#label(labelOf(type), palette.name),
        height: 2 * NODE.radius,
        position: { x: 0, y: 0, z: NODE.depth / 2 + NODE.above },
        alphaMode: 'mask',
        billboardMode: 'none',
      })
      face.addChild(label)
    }
    group.addChild(face)
    // one ball, or for a wide node one capsule along the right of the camera
    const capsule = width > 1 ? this.#capsule(half) : undefined
    const [solidShape, wireShape] = capsule
      ? [capsule.solid, capsule.wire]
      : [shapes.ball, shapes.ballWire]
    const ball = tip ? undefined : new Mesh3D({ geometry: solidShape, material: skin.solid })
    if (ball) (capsule ? face : group).addChild(ball)
    const balls: Part[] = !ball
      ? []
      : [
          {
            mesh: ball,
            solid: { geometry: solidShape, material: skin.solid },
            wire: { geometry: wireShape, material: skin.wire },
          },
        ]
    const dashes = ringDashes(half, BALL.radius, 0, tip ? TIP_BOX : undefined)
    const ring = new Mesh3D({
      geometry: new Geometry3D({
        positions: dashes,
        indices: Uint32Array.from({ length: dashes.length / 3 }, (_, i) => i),
        topology: 'line-list',
        dynamic: true,
      }),
      material: looks.chosenLine,
    })
    // in `face`, so it turns to the camera
    face.addChild(ring)
    this.root.addChild(group)
    const node = {
      group,
      type,
      face,
      hit,
      body,
      label,
      front,
      picture: new Map(),
      balls,
      width,
      ring,
      phase: 0,
      ports: new Map(),
    }
    this.#nodes.set(id, node)
    if (icon) this.#sketch(node, icon)
  }

  /** From the middle of a wide node to its end, in discs. */
  #reach(id: string) {
    return (this.halfOf(id) + NODE.radius) / NODE.radius
  }

  /** The note of the key at a place of a node, in discs from its middle, y down. */
  keyOf(id: string, at: { x: number; y: number }) {
    if (this.widthOf(id) > 1) {
      const values = this.#values.get(id) as { pitch: number; range: number } | undefined
      return keyAt(at, this.#reach(id), values ?? KEYBOARD)
    }
    // a pad has one note, and all of its square plays it
    const values = this.#values.get(id) as { pitch: number } | undefined
    if (this.#graph?.nodes.find((n) => n.id === id)?.type === 'Pad' && values && onPad(at))
      return values.pitch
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
    this.#wayDirty = true
    this.#revised = -1
    this.#stale.clear()
    this.#head.clear()
    for (const link of this.#links.values()) this.#destroyShapes(link)
    for (const { picture, ring } of this.#nodes.values()) {
      for (const part of picture.values()) this.#erase(part)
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
    if (this.#next) {
      this.#dropLooks()
      this.#theme = this.#next
      this.#next = undefined
      this.#looks = materials(this.#theme)
    }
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
      const material = linkMaterial(this.#theme.link)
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
    this.#refreshClips(nodes)
    for (const { id, event } of nodes) {
      if (this.#holding === id) continue
      const was = this.#values.get(id) as Record<string, unknown> | undefined
      if (event?.kind === 'midi' || event?.kind === 'midiOut') {
        if (was?.channel === event.channel && was.device === event.device) continue
        this.setValues(id, { ...was, channel: event.channel, device: event.device })
      } else if (event?.kind === 'monitor' && was && was.mode !== event.mode) {
        this.setValues(id, { ...was, mode: event.mode })
      } else if ((event?.kind === 'keyboard' || event?.kind === 'pad') && was) {
        if (was.thru !== event.thru) this.setValues(id, { ...was, thru: event.thru })
      }
    }
  }

  /** Whether a clip starts by itself follows the graph, except on one that is held. */
  #refreshClips(nodes: Graph['nodes']) {
    for (const { id, event } of nodes) {
      const was = this.#values.get(id) as Record<string, unknown> | undefined
      if (
        event?.kind === 'clip' &&
        was &&
        id !== this.#holding &&
        was.autostart !== event.autostart
      )
        this.setValues(id, { ...was, autostart: event.autostart })
    }
  }

  /** What is not in the code has its values in the graph: a tip, a pad, a keyboard. A press is kept. */
  #readEvents({ nodes }: Graph) {
    for (const { id, type, event, inputs, outputs, members } of nodes) {
      // a class of the code made of other nodes: how many
      if (members) this.#values.set(id, { ...this.#values.get(id), [MEMBERS]: members.length })
      // the channels are in the constructor, and the graph knows how many
      if (type === 'ChannelSplitterNode')
        this.#values.set(id, { numberOfOutputs: outputs ?? CHANNELS.fallback })
      if (type === 'ChannelMergerNode')
        this.#values.set(id, { numberOfInputs: inputs ?? CHANNELS.fallback })
      const values = this.#eventValues(id, type, event)
      if (values) this.#values.set(id, values)
    }
  }

  /** The values of a node that is not in the code, from what the graph knows of it. */
  #eventValues(id: string, type: string, event: GraphNode['event']): object | undefined {
    const down = this.#keys.get(id)
    switch (event?.kind) {
      case 'clip':
        // what it does is live, and the look while the code does not run is its own
        return {
          ...(this.#running ? this.#values.get(id) : this.#kindOf(id)?.idle),
          autostart: event.autostart,
        }
      case 'tip':
        return { text: event.text }
      case 'midi':
      case 'midiOut':
        return { channel: event.channel, device: event.device, active: down }
      case 'monitor':
        return {
          log: (this.#values.get(id) as { log?: unknown } | undefined)?.log ?? [],
          mode: event.mode,
        }
      case 'pad':
        return {
          pitch: event.pitch,
          thru: event.thru,
          held: down !== undefined,
          monitored: this.#heard.get(id),
        }
    }
    if (type !== 'Keyboard') return
    return {
      pitch: event?.kind === 'keyboard' ? event.pitch : KEYBOARD.pitch,
      range: event?.kind === 'keyboard' ? event.range : KEYBOARD.range,
      thru: event?.kind === 'keyboard' ? event.thru : true,
      down,
      monitored: this.#heard.get(id),
    }
  }

  /** Forgets what is known of the nodes, which was of another document. */
  forget() {
    this.#values.clear()
    this.#signals = {}
    this.#floors.clear()
    this.#facing.clear()
  }

  /** Drops what is known of nodes that are of another type now. */
  #outdate({ nodes }: Graph) {
    const types = new Map(this.#graph?.nodes.map((n) => [n.id, n.type]))
    for (const { id, type } of nodes) {
      if (!types.has(id) || types.get(id) === type) continue
      this.#values.delete(id)
      const { [id]: _, ...rest } = this.#signals
      this.#signals = rest
    }
  }

  #kindOf(id: string): NodeKind | undefined {
    const type = this.#graph?.nodes.find((n) => n.id === id)?.type
    return type === undefined ? undefined : kindOf(type)
  }

  /** What a node shows, when its type shows more than a name and the values are known. */
  /** Whether a node is a tip, which is a rectangle and not a disc. */
  isTip(id: string) {
    return this.#nodes.get(id)?.type === 'Tip'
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
    const drawn = JSON.stringify([
      values,
      hidden,
      [...off],
      chosen,
      time,
      hover,
      this.#named[node.type],
    ])
    if (node.drawn === drawn) return
    node.drawn = drawn
    const text = this.#named[node.type]
    if (node.label) node.label.visible = false
    if (text !== undefined && node.label) {
      node.label.texture = this.#label(text, this.#theme.palette(node.type).name)
      node.label.visible = true
      this.#sketch(node, [])
      return
    }
    // a type that has a text of its own, as its name is on the face of a node without a picture
    const say = kind.say?.(values)
    if (node.label && say) {
      node.label.texture = this.#label(say, this.#theme.palette(node.type).text)
      node.label.visible = true
    }
    if (node.type === 'Tip') this.#say(node, (values as { text: string }).text)
    this.#sketch(
      node,
      kind.shapes(values, {
        theme: this.#theme,
        palette: this.#theme.palette(node.type),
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
        this.#wayDirty = true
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
    this.#wayDirty = true
    this.#arrange(moved)
  }

  /**
   * Which cells are in the way of links now, and what changed since: a node that is
   * taken off the grid or put on it leaves or brings its cells.
   */
  #refreshWay() {
    if (!this.#wayDirty) return
    this.#wayDirty = false
    const next = new Map<string, { x: number; y: number }>()
    for (const [id, anchor] of this.cells) {
      if (this.#moving.has(id)) continue
      for (const h of cellsOf(anchor, this.widthOf(id))) next.set(cellKey(h), toWorld(h))
    }
    const cells = [
      ...[...next].filter(([k]) => !this.#way.has(k)).map(([, p]) => p),
      ...[...this.#way].filter(([k]) => !next.has(k)).map(([, p]) => p),
    ]
    this.#way = next
    if (!cells.length) return
    this.#wayList = [...next.values()]
    this.#changes.push({ version: ++this.#version, cells })
  }

  /**
   * Whether the change of the cells in the way can have changed the shortest path of a
   * link. A shorter path than the one it has lies inside the ellipse of its two ends with
   * its length as the sum of the distances, and so does a cell that touches the old one.
   */
  #touches({ route }: Link) {
    const { at, length, a, b } = route!
    const reach = length + 2 * REACH
    return this.#changes.some(
      ({ version, cells }) =>
        version > at &&
        cells.some(
          (c) => Math.hypot(c.x - a[0], c.y - a[1]) + Math.hypot(c.x - b[0], c.y - b[1]) <= reach,
        ),
    )
  }

  /** The path of a link round the nodes that are in the way. */
  #route(link: Link) {
    const [a, b] = link.ends!
    const path = pathBetween(a, b, this.#wayList)
    link.flat = path.points
    link.routed = path.routed
    link.route = {
      ends: endsKey(a, b),
      at: this.#version,
      length: lengthOf(path.points),
      a: a.at,
      b: b.at,
    }
  }

  /**
   * Places the nodes, their ports and the paths of the links. With `moved`, only what
   * these nodes change: their ports and those of the nodes that they are linked to, and
   * the links that end there. Routing is the costly part, so a link keeps its path until
   * its ends move, or a node that comes into the way or leaves it can change it.
   */
  #arrange(moved?: ReadonlySet<string>) {
    const until = performance.now() + ROUTE_BUDGET
    const near = this.#place(moved)
    this.#refreshWay()
    // the links that end at these nodes have new ends
    const reshape = this.#reend(moved ? this.#linksAt(near) : this.#links.keys())
    this.#revise()
    // while nodes are moved nothing is in a hurry: a few in each frame when they rest
    if (!moved?.size) this.#routeStale(until, reshape)
    if (!this.#stale.size) this.#changes.length = 0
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
    const ports = portsOf(this.#graph!, this.centers, undefined, this.#offers, near, this.#edges)
    for (const [id, list] of ports) {
      const node = this.#nodes.get(id)
      if (!node) continue
      this.#head.set(id, list)
      this.#keepPorts(node, list)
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
        this.#stale.delete(id)
      } else if (link.route?.ends !== endsKey(a, b)) {
        this.#route(link)
        this.#stale.delete(id)
      }
    }
    return reshape
  }

  /**
   * Routes the links that are stale, as many as the time allows and one at least. A route
   * takes about as long as the last ones did, so one that would run over is left for the next frame.
   */
  #routeStale(until: number, reshape: Set<string>) {
    let first = true
    for (const id of this.#stale) {
      const now = performance.now()
      if (!first && now + this.#routeMs > until) break
      first = false
      this.#stale.delete(id)
      const link = this.#links.get(id)
      if (!link?.route || link.route.at === this.#version) continue
      this.#route(link)
      this.#routeMs = 0.7 * this.#routeMs + 0.3 * (performance.now() - now)
      reshape.add(id)
    }
  }

  /** Sorts out which links the cells that came into the way or left it can change. */
  #revise() {
    if (this.#revised === this.#version) return
    this.#revised = this.#version
    for (const [id, link] of this.#links) {
      if (!link.route || link.route.at === this.#version) continue
      if (this.#touches(link)) this.#stale.add(id)
      else link.route.at = this.#version
    }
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

  /** A mesh for each port of a node, and none besides. */
  #keepPorts(node: Node, ports: Port[]) {
    const kept = new Map<string, Part>()
    for (const port of ports) {
      const part = node.ports.get(port.id) ?? this.#port(port)
      if (!node.ports.has(port.id)) node.face.addChild(part.mesh)
      kept.set(port.id, part)
    }
    for (const [id, { mesh }] of node.ports) if (!kept.has(id)) mesh.destroy()
    node.ports = kept
  }

  /**
   * Places the ports and shapes the links for how the camera is turned. Ports stay
   * where they are head on, and only turn with the camera. With facing ports they
   * face their peer as seen.
   */
  #aim(only?: { nodes: ReadonlySet<string>; links: ReadonlySet<string> }) {
    const { right, up } = basis(this.#turn)
    const view = this.#facingPorts ? { right, up } : undefined
    const seen = portsOf(this.#graph!, this.centers, view, this.#offers, only?.nodes, this.#edges)
    if (only) for (const [id, ports] of seen) this.#seen.set(id, ports)
    else this.#seen = seen
    for (const id of only?.nodes ?? this.#nodes.keys()) {
      const ports = this.#nodes.get(id)?.ports
      if (!ports) continue
      // each node is turned as far as it is: to its floor, or to the camera
      const mine = this.#basisOf(id)
      const mineBack = cross(mine.right, mine.up)
      for (const port of this.#seen.get(id)!) {
        const x = placeOf(port.kind) * Math.cos(port.angle)
        const y = placeOf(port.kind) * Math.sin(port.angle)
        const mesh = ports.get(port.id)!.mesh
        // from the middle of the node to that of the cell of the port
        const cell = port.center.x - this.centers.get(id)!.x
        // inside `face`, which has the turn of the camera: a place in the world is
        // expressed in the camera's frame
        const [rx, ry, rz] = this.#facingPorts
          ? [x, y, 0]
          : [mine.right, mine.up, mineBack].map((axis) => along(x, y, axis))
        mesh.position.set(cell + rx!, ry!, rz!)
        // a triangle points the way of the signal, into the node
        if (port.kind === 'param') {
          const turn = Math.atan2(ry!, rx!) + Math.PI
          mesh.quaternion.set(0, 0, Math.sin(turn / 2), Math.cos(turn / 2))
        }
      }
    }
    for (const id of only?.links ?? this.#links.keys()) {
      const link = this.#links.get(id)
      if (link) this.#shape(link, { right, up })
    }
  }

  /** From where the cell of a port is in the plane to where the turned node has it. */
  #swing(node: string, port: Port): Vec3 {
    const { right } = this.#basisOf(node)
    const cell = port.center.x - this.centers.get(node)!.x
    return [cell * (right[0] - 1), cell * right[1], cell * right[2]]
  }

  /** The points of a link, which ends at its ports wherever the camera has them. */
  #pointsOf(link: Link) {
    const ids = endsOf(link.edge)
    const seen = (node: string, id: string) => {
      const port = this.#seen.get(node)!.find((p) => p.id === id)!
      const swing = this.#swing(node, port)
      const { x, y } = port.center
      const { z } = this.centers.get(node)!
      const [cos, sin] = [Math.cos(port.angle), Math.sin(port.angle)]
      const { right, up } = this.#basisOf(node)
      const out: Vec3 = [
        cos * right[0] + sin * up[0],
        cos * right[1] + sin * up[1],
        cos * right[2] + sin * up[2],
      ]
      const reach = reachOf(port.kind)
      const at: Vec3 = [
        x + swing[0] + reach * out[0],
        y + swing[1] + reach * out[1],
        z + swing[2] + reach * out[2],
      ]
      return { at, out, swing }
    }
    const a = seen(link.edge.from, ids.from)
    const b = seen(link.edge.to, ids.to)
    if (!this.#facingPorts) {
      const still = [...a.swing, ...b.swing].every((d) => Math.abs(d) < 1e-9)
      return still ? link.flat : shifted(link.flat, a.swing, b.swing)
    }
    if (!link.routed) return curveBetween(a.at, a.out, b.at, b.out, SEGMENTS.link)
    // a way around stays in the plane, with a bend into each port
    const [one, two] = link.ends!
    return shifted(link.flat, minus(a.at, one.at), minus(b.at, two.at))
  }

  /** The ribbon of a link, turned to the camera. */
  #shape(link: Link, view: Basis) {
    link.points = this.#pointsOf(link)
    const back = cross(view.right, view.up)
    const data = ribbonOf(linkPieces(link.points, link.edge.kind), LINK.width, back)
    const { part } = link
    // the same number of points: only move them
    if (part && part.solid.geometry.positions.length === data.positions.length) {
      part.solid.geometry.positions = data.positions
      part.solid.geometry.normals = data.normals
      part.wire.geometry.positions = data.positions
      return
    }
    const geometry = new Geometry3D({ ...data, dynamic: true, quantizeNormals: false })
    const wire = new Geometry3D({
      positions: data.positions,
      indices: edgesOf(data.indices),
      topology: 'line-list',
      dynamic: true,
    })
    link.part = {
      mesh: link.mesh,
      solid: { geometry, material: link.material },
      wire: { geometry: wire, material: this.#looks.linkLine },
    }
    link.mesh.geometry = this.#wireframe ? wire : geometry
    part?.solid.geometry.destroy(true)
    part?.wire.geometry.destroy(true)
  }

  /** Turns the ports to the camera. */
  orient({ x, y, z, w }: { x: number; y: number; z: number; w: number }) {
    const last = this.#turn
    if (Math.hypot(x - last.x, y - last.y, z - last.z, w - last.w) < 1e-5) return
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
    const { x, y, z } = this.#turn
    return turned || Math.hypot(x, y, z) < 1e-3
  }

  /** Ports that face their peer as seen, instead of staying in the plane. */
  setFacingPorts(facing: boolean) {
    if (facing === this.#facingPorts) return
    this.#facingPorts = facing
    if (this.#graph) this.#aim()
  }

  /** Gives each mesh its shape and look, for the way of drawing and the selection. */
  #paint() {
    const { chosenLink, chosenLine, portLine } = this.#looks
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
      // one that is only under the pointer stands still
      if (!chosen && node.phase) this.#turnRing(node, 0)
      for (const port of ports.values()) paint(port)
    }
    for (const [id, { part }] of this.#links)
      paint(part!, this.#chosen.has(id) ? chosenLink : undefined)
  }

  /** Routes the links that still have an old path, a few at a time. */
  #catchUp() {
    if (this.#stale.size && this.#graph) this.#arrange(new Set())
  }

  /** Moves the dashes of the outline of a node to a phase. */
  #turnRing(node: Node, phase: number) {
    const { ring, width } = node
    node.phase = phase
    const half = width > 1 ? centerOf({ q: 0, r: 0 }, width).x : 0
    const box = node.type === 'Tip' ? TIP_BOX : undefined
    ring.geometry.positions = ringDashes(half, BALL.radius, phase, box)
  }

  /**
   * Crosses out the muted nodes and dims them, dims the silenced ones and dashes the rims
   * of the soloed ones.
   */
  mark({
    muted = [],
    silenced = [],
    soloed = [],
    closed = [],
  }: Pick<ViewState, 'muted' | 'silenced' | 'soloed' | 'closed'>) {
    this.#closed = new Set(closed)
    this.#dash(soloed)
    for (const [id, node] of this.#nodes) {
      const of = muted.includes(id) ? 'muted' : silenced.includes(id) ? 'silenced' : undefined
      if (node.marks?.of === of) continue
      for (const mesh of node.marks?.meshes ?? []) mesh.destroy()
      node.marks = undefined
      if (!of) continue
      const { cap, text } = this.#theme.palette(node.type)
      const veil = this.#look(
        this.#veils,
        cap,
        (c) => new FlatMaterial({ baseColor: c, alphaMode: 'blend', alpha: MIX.veil }),
      )
      const meshes = [new Mesh3D({ geometry: this.#markShapes.veil, material: veil })]
      if (of === 'muted')
        meshes.push(
          ...this.#markShapes.cross.map(
            (geometry) => new Mesh3D({ geometry, material: this.#flat(text) }),
          ),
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
      const shapes = this.#bodies.get(node.width)!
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

  show(selected: readonly string[], wireframe: boolean, balls: boolean) {
    this.#chosen = new Set(selected)
    // one selected node turns to the camera; with more, or none, all lie on their floor
    for (const [id, glide] of this.#facing) glide.to(this.#faces(id) ? 1 : 0, MOTION.billboard)
    this.#wireframe = wireframe
    this.#balls = balls
    for (const id of this.#values.keys()) this.#draw(id)
    this.#paint()
  }

  /**
   * Takes what the nodes are doing. A node with many instances has no meter: when
   * another one was made while playing, its links flash.
   */
  live(nodes: Record<string, NodeLive>, playing: boolean) {
    this.#signals = nodes
    this.#read(nodes)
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
          : kind?.read(node, this.#values.get(id))
      if (values) this.#values.set(id, values)
    }
  }

  #running = false

  /** Nodes that look different while the code does not run take their idle look, or let go of it. */
  #run(playing: boolean) {
    this.#running = playing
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
      if (this.#chosen.has(id)) this.#turnRing(node, this.#march)
    this.#turnRims(ms)
    if (playing) {
      this.#time += ms / 1000
      for (const id of this.#values.keys()) if (this.#kindOf(id)?.moves) this.#draw(id)
    }
    for (const [id, link] of this.#links) {
      const { from, kind, output } = link.edge
      // only output 0 is metered
      // a meter is before the gates: a closed link has nothing of it
      const metered = playing && output === 0 && !this.#closed.has(id)
      const peak = metered ? this.#signals[from]?.signal?.peak : undefined
      link.level = smooth(link.level, level(peak ?? 0, kind), ms)
      const lit = id === this.#hovered.link ? HOVER : 0
      const strength = DIM + BRIGHT * Math.max(link.level, lit)
      const { emissive } = link.material
      if (emissive && emissive.strength !== strength) emissive.strength = strength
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
  portsOf(id: string): readonly { id: string; kind: 'in' | 'param' | 'out'; connected: boolean }[] {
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
    this.#dropLooks()
    for (const geometry of Object.values(this.#shapes)) geometry.destroy()
    const { veil, cross } = this.#markShapes
    for (const geometry of [veil, ...cross]) geometry.destroy(true)
    for (const { solid, wire } of this.#capsules.values()) {
      solid.destroy(true)
      wire.destroy(true)
    }
    for (const shared of [...this.#bodies.values(), ...Object.values(this.#portShapes)])
      for (const geometry of Object.values(shared)) geometry.destroy()
  }
}
