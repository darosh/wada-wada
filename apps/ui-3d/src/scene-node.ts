// A node of the scene: its body, ball, outline and ports, and what puts a picture on its front.

import {
  Box,
  Container3D,
  Geometry3D,
  Material3D,
  Mesh3D,
  Sphere,
  Sprite3D,
  Vector3,
  type Pointer3DEvent,
} from '@pixi/3d'
import { labelOf } from './labels.ts'
import { centerOf } from './footprint.ts'
import { BALL, GRID, NODE, TIP } from './config.ts'
import { placeAt, type Port } from './ports.ts'
import { iconOf } from './nodes/icons.ts'
import { NUMBER } from './nodes/slider.ts'
import { saysText, TIP_BOX } from './nodes/tip.ts'
import type { Shape } from './nodes/shape.ts'
import type { Palette } from './theme.ts'
import { edgesOf, ringDashes } from './line.ts'

import type { Kit } from './scene-kit.ts'
import type { Drawn, Part } from './scene-shapes.ts'

/** A node: everything of it moves with `group`, and `face` turns to the camera. */
export interface Node {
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
  drawn?: unknown[]
  /** On the front of the body, measured in discs. */
  front: Container3D
  /** Its rim is dashed and turns: it is soloed. */
  dashed?: boolean
  /** The veil of a muted, bypassed or silenced node, with the X of a muted one, or the slash of a bypassed one. */
  marks?: { of: 'muted' | 'bypassed' | 'silenced'; meshes: Mesh3D[] }
  /** The volume of the node: one ball, or one capsule over all its cells. */
  balls: Part[]
  /** How many cells it takes. */
  width: number
  /** The dashed outline, of a selected node or one under the pointer. */
  ring: Mesh3D
  /** Where its dashes have moved to. */
  phase: number
  /** The shared march when its dashes began to turn, so that they start from rest. */
  turnFrom?: number
  /** By port id. */
  ports: Map<string, Part>
}

/** The front and the rim of the body of a node, with a rim of this colour. */
function bodyParts(kit: Kit, width: number, { ring: color, cap }: Palette): Part[] {
  const shapes = kit.bodyShapes(width)
  const rim = kit.rim(color)
  return [
    { geometry: shapes.cap, wire: shapes.capWire, material: kit.flat(cap) },
    { geometry: shapes.rim, wire: shapes.rimWire, material: rim },
  ].map(({ geometry, wire, material }, i) => ({
    plate: i === 0,
    mesh: new Mesh3D({ geometry, material }),
    solid: { geometry, material },
    wire: { geometry: wire, material: kit.line(color) },
  }))
}

/** Gives a part the shape and look of the way of drawing, or the look of a selected one. */
export function applyPart(kit: Kit, wireframe: boolean, part: Part, highlight?: Material3D) {
  const { geometry, material } = wireframe ? part.wire : part.solid
  part.mesh.geometry = geometry
  part.mesh.visible = !(wireframe && part.plate)
  part.mesh.material = highlight ? (wireframe ? kit.looks.chosenLine : highlight) : material
}

/** The points that a drifting wave was made from: it is made again only when they are other. */
const madeFrom = new WeakMap<Drawn, Float32Array>()

/** Puts these shapes on the front of a node, in place of what was there. */
export function sketchNode(kit: Kit, wireframe: boolean, node: Node, shapes: Shape[]) {
  const kept = new Map<string, Drawn>()
  for (const { key, color, layer, positions, indices, uvs, drift } of shapes) {
    let part = node.picture.get(key)
    if (part && drift && madeFrom.get(part) === positions) {
      // the same wave: it drifts in the shader
    } else if (part && !drift && part.solid.geometry.positions.length === positions.length) {
      // the same number of points: only move them
      part.solid.geometry.positions = positions
      part.wire.geometry.positions = positions
    } else {
      if (part) eraseDrawn(part)
      const geometry = new Geometry3D({ positions, indices, uvs, dynamic: true })
      const wire = new Geometry3D({
        positions,
        indices: edgesOf(indices),
        uvs,
        topology: 'line-list',
        dynamic: true,
      })
      const mesh = new Mesh3D({ geometry, material: kit.flat(color) })
      node.front.addChild(mesh)
      part = {
        mesh,
        solid: { geometry, material: kit.flat(color) },
        wire: { geometry: wire, material: kit.line(color) },
      }
      if (drift) madeFrom.set(part, positions)
    }
    part.mesh.position.set(0, 0, (layer * NODE.layer) / NODE.radius)
    part.solid.material = drift ? kit.drift(color) : kit.flat(color)
    part.wire.material = drift ? kit.driftLine(color) : kit.line(color)
    applyPart(kit, wireframe, part)
    kept.set(key, part)
  }
  for (const [key, part] of node.picture) if (!kept.has(key)) eraseDrawn(part)
  node.picture = kept
}

export function eraseDrawn({ mesh, solid, wire }: Drawn) {
  mesh.destroy()
  solid.geometry.destroy(true)
  wire.geometry.destroy(true)
}

/** Which shape a port has: a note port is a square, and a sound port is round. */
export const shapeOf = ({ kind, note }: Pick<Port, 'kind' | 'note'>) =>
  kind === 'param' || !note ? kind : kind === 'in' ? 'noteIn' : 'noteOut'

export function portPart(kit: Kit, port: Port): Part {
  const { port: material, portLine } = kit.looks
  const { solid: geometry, wire } = kit.portShapes[shapeOf(port)]
  const place = placeAt(port)
  const mesh = new Mesh3D({
    geometry,
    material,
    position: { x: place * Math.cos(port.angle), y: place * Math.sin(port.angle), z: 0 },
  })
  if (port.tip) mesh.scale.set(TIP.link, TIP.link, 1)
  return {
    mesh,
    solid: { geometry, material },
    wire: { geometry: wire, material: portLine },
  }
}

/** A mesh for each port of a node, and none besides. */
export function keepPorts(kit: Kit, node: Node, ports: Port[]) {
  const kept = new Map<string, Part>()
  for (const port of ports) {
    const part = node.ports.get(port.id) ?? portPart(kit, port)
    if (!node.ports.has(port.id)) node.face.addChild(part.mesh)
    kept.set(port.id, part)
  }
  for (const [id, { mesh }] of node.ports) if (!kept.has(id)) mesh.destroy()
  node.ports = kept
}

/** A tip that is about nothing shows where to take hold only when it is under the pointer or chosen. */
export function showPorts(node: Node, ports: readonly Port[] = [], reached: boolean) {
  if (!saysText(node.type)) return
  for (const { id, connected } of ports) node.ports.get(id)!.mesh.visible = connected || reached
}

export function createNode(
  kit: Kit,
  {
    type,
    width,
    turn,
    onpress,
  }: {
    type: string
    width: number
    turn: [number, number, number, number]
    onpress: (event: Pointer3DEvent) => void
  },
): Node {
  const shapes = kit.shapes
  const looks = kit.looks
  const destination = type === 'AudioDestinationNode'
  const palette = kit.theme.palette(type)
  const skin = destination
    ? { solid: looks.destination, wire: looks.destinationLine }
    : kit.shell(palette.ball)
  /** From the middle of the node to that of its first and last cell. */
  const half = centerOf({ q: 0, r: 0 }, width).x
  // not the balls: picking skips what is not visible
  const hit = new Container3D({ eventMode: 'static' })
  // a tip has no ball: all of the rectangle between two sides of its cell is its own
  const tip = saysText(type)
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
  hit.on('pointerdown', onpress)
  const group = new Container3D()
  const face = new Container3D()
  const [fx, fy, fz, fw] = turn
  face.quaternion.set(fx, fy, fz, fw)
  const body = tip ? [] : bodyParts(kit, width, palette)
  const front = new Container3D({
    position: { x: 0, y: 0, z: NODE.depth / 2 + NODE.above },
    scale: { x: NODE.radius, y: NODE.radius, z: NODE.radius },
  })
  face.addChild(hit, ...body.map((part) => part.mesh), front)
  // a wide node shows its keys, any other its sign, or else its name until it has a
  // picture
  let label: Sprite3D | undefined
  const icon = iconOf(type, kit.theme)
  // a slider says its name and value above its track
  const slider = type === 'Slider'
  if (slider || (width === 1 && !icon && !tip)) {
    label = new Sprite3D({
      texture: kit.text.label(labelOf(type), palette.name),
      height: 2 * NODE.radius,
      position: { x: 0, y: slider ? NUMBER * NODE.radius : 0, z: NODE.depth / 2 + NODE.above },
      alphaMode: 'blend',
      billboardMode: 'none',
    })
    face.addChild(label)
  }
  group.addChild(face)
  // one ball, or for a wide node one capsule along the right of the camera
  const capsule = width > 1 ? kit.capsule(half) : undefined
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
  return {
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
}
