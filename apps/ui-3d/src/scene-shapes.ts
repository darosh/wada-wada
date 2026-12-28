// The shapes, looks and meshes that many nodes of the scene share.
import {
  FlatMaterial,
  Geometry3D,
  Material3D,
  Mesh3D,
  SphereGeometry,
  srgbToLinear,
} from '@pixi/3d'
import { Color } from 'pixi.js'
import { centerOf } from './footprint.ts'
import { BALL, LINK, MIX, NODE, PORT, SEGMENTS } from './config.ts'
import { dashesOf, discData, extrudeData, lineData, puckData, type Point } from './solid.ts'
import type { Theme } from './theme.ts'
import { edgesOf } from './line.ts'
import { flowBit } from './flow-bit.ts'

/** A depth bias of a link, from its id, so that it is the same each time it is made. */
export const biasOf = (id: string) => {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return -(1 + (hash % LINK.bias.steps)) * LINK.bias.unit
}

/** The depth bias of a link in front of the others: one that is selected, or under the pointer. */
export const frontBias = () => -(LINK.bias.steps + 1) * LINK.bias.unit

/** How a link glows as a whole, with the Flow FX on or off. */
export const glowOf = (flow: boolean) => (flow ? LINK.glowFlow : LINK.glow)

/** The colour that a link has by itself: darker than its own, so that the glow can be told. */
export const linkBase = (color: string, flow: boolean) => {
  const { own } = glowOf(flow)
  return new Color(color).multiply([own, own, own]).toNumber()
}

/**
 * The dots of a link at a level of its signal: a stronger one has a longer, brighter trail. A
 * dashed link has them boosted, as it shows only pieces of the trail. Nothing is seen when the
 * dots are off.
 */
export const dotsOf = (level: number, dashed: boolean, on = true) => {
  const { tail, appear, dashed: boost } = LINK.flow
  const full = Math.min(1, level)
  return {
    tail: (tail.least + (tail.most - tail.least) * full) * (dashed ? boost.tail : 1),
    reach: full * (dashed ? boost.reach : 1),
    seen: on ? Math.min(1, level * appear) : 0,
  }
}

/**
 * The look of one link. Darker than its colour, so that the glow can be told. Two links that
 * run on each other are at the same depth: the bias tells which one is in front, so that they do
 * not flicker into stripes (WebGL only, WebGPU ignores it).
 */
export const linkMaterial = (color: string, id: string, flow = false) => {
  const material = new Material3D({
    baseColor: linkBase(color, flow),
    roughness: 0.5,
    metallic: 0,
    alphaMode: 'blend',
    alpha: LINK.idle.stop,
    emissive: { color, strength: glowOf(flow).dim },
    extraBits: [flowBit],
  })
  const { period, speed, head, gain } = LINK.flow
  Object.assign(material.data, { period, speed, head, gain, ...dotsOf(0, false) })
  // linear light, as the shader adds it to the emissive
  material.data.tint = [...new Color(color).toArray().slice(0, 3).map(srgbToLinear), 1]
  material.state.polygonOffset = biasOf(id)
  return material
}

export const glow = (color: string, strength: number) =>
  new Material3D({
    baseColor: color,
    roughness: 0.5,
    metallic: 0,
    emissive: { color, strength },
  })

export const shell = (color: string, alpha: number, emissive = 0) =>
  new Material3D({
    baseColor: color,
    roughness: 0.2,
    metallic: 0,
    alphaMode: 'blend',
    alpha,
    emissive: { color, strength: emissive },
  })

/** The same shape as lines. */
export const wireOf = (positions: Float32Array, triangles: ArrayLike<number>) =>
  new Geometry3D({ positions, indices: edgesOf(triangles), topology: 'line-list' })

export const wired = (geometry: Geometry3D) =>
  wireOf(geometry.positions as Float32Array, geometry.indices)

export const line = (color: string) => new FlatMaterial({ baseColor: color })

/** A mesh in both ways of drawing it. */
export interface Part {
  mesh: Mesh3D
  /** The front plate of a body: it is not drawn as a wireframe, which would cover what is on it. */
  plate?: boolean
  solid: { geometry: Geometry3D; material: Material3D | FlatMaterial }
  wire: { geometry: Geometry3D; material: FlatMaterial }
}

/** The body of a node this wide, which many share. */
export function bodyOf(width: number) {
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
export const extruded = (data: ReturnType<typeof extrudeData>) => ({
  solid: new Geometry3D({ ...data, quantizeNormals: false }),
  wire: wireOf(data.positions, data.indices),
})

export const circle = (radius: number) =>
  Array.from({ length: PORT.sides }, (_, i): Point => {
    const angle = (2 * Math.PI * i) / PORT.sides
    return [radius * Math.cos(angle), radius * Math.sin(angle)]
  })

/** A square on its corner, as wide across as the circle of the same radius. */
const diamond = (r: number): Point[] => [
  [r, 0],
  [0, r],
  [-r, 0],
  [0, -r],
]

/** The shape of each kind of connection point, which many share. */
export function portShapes() {
  // pointing along x
  const arrow: Point[] = [
    [PORT.arrowLong / 2, 0],
    [-PORT.arrowLong / 2, PORT.arrowWide / 2],
    [-PORT.arrowLong / 2, -PORT.arrowWide / 2],
  ]
  return {
    out: extruded(extrudeData(circle(PORT.column), PORT.depth)),
    in: extruded(extrudeData(circle(PORT.ring), PORT.depth, PORT.hole)),
    noteOut: extruded(extrudeData(diamond(PORT.column), PORT.depth)),
    noteIn: extruded(extrudeData(diamond(PORT.ring), PORT.depth, PORT.hole)),
    param: extruded(extrudeData(arrow, PORT.depth)),
  }
}

/** A shape of a picture as drawn. */
export interface Drawn extends Part {
  wire: { geometry: Geometry3D; material: FlatMaterial }
  solid: { geometry: Geometry3D; material: FlatMaterial }
}

/** The shapes that many meshes share. */
export function geometries() {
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
export function capsuleOf(half: number) {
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
export function materials(theme: Theme) {
  // a selected link is in front of the links that run on it
  const chosenLink = glow(theme.selected, 1)
  chosenLink.state.polygonOffset = frontBias()
  return {
    portLine: line(theme.port),
    linkLine: line(theme.link),
    chosenLine: line(theme.selected),
    destinationLine: line(theme.palette('AudioDestinationNode').ring),
    destination: shell(theme.palette('AudioDestinationNode').ball, 0.3),
    port: glow(theme.port, 0.35),
    chosenLink,
  }
}

export const flatOf = ({ positions, indices }: ReturnType<typeof discData>) =>
  new Geometry3D({ positions, indices })

/** What goes over a muted node, in discs: a veil over its picture, and an X to its rim. A bypassed one has one stroke of it. */
export function markShapes() {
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
