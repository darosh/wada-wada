// The paths of links as the camera sees them, and the ribbons that are drawn along them.

import { Geometry3D, type FlatMaterial, type Material3D, type Mesh3D } from '@pixi/3d'
import type { GraphEdge } from '@wada-wada/graph'
import { type Basis } from './basis.ts'
import { LINK, SEGMENTS, TIP } from './config.ts'
import { curveBetween, edgesOf, linkPieces, ribbonOf, type Vec3 } from './line.ts'
import { endsOf, reachAt, type Port } from './ports.ts'
import { shifted, type End } from './route.ts'
import type { Part } from './scene-shapes.ts'

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

export interface Link {
  edge: GraphEdge
  mesh: Mesh3D
  part?: Part
  /** Its own, as each link glows with its own signal. */
  material: Material3D
  /** How strongly it glows now, 0 to 1. */
  level: number
  /** What its glow was last set to: the material gives it back in another precision. */
  strength?: number
  /** What its opacity was last set to, for the same reason. */
  opacity?: number
  /** Whether it is in front of the links that run on it, opaque: under the pointer. */
  front?: boolean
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

/** What the paths of links depend on in the scene. */
export interface PointsContext {
  /** The ports as they are drawn, by node. */
  seen: ReadonlyMap<string, Port[]>
  centers: ReadonlyMap<string, { x: number; y: number; z: number }>
  basisOf: (node: string) => Basis
  facingPorts: boolean
}

/** From where the cell of a port is in the plane to where the turned node has it. */
function swingOf(ctx: PointsContext, node: string, port: Port): Vec3 {
  const { right } = ctx.basisOf(node)
  const cell = port.center.x - ctx.centers.get(node)!.x
  return [cell * (right[0] - 1), cell * right[1], cell * right[2]]
}

/** The points of a link, which ends at its ports wherever the camera has them. */
export function pointsOf(link: Link, ctx: PointsContext) {
  const ids = endsOf(link.edge)
  const seen = (node: string, id: string) => {
    const port = ctx.seen.get(node)!.find((p) => p.id === id)!
    const swing = swingOf(ctx, node, port)
    const { x, y } = port.center
    const { z } = ctx.centers.get(node)!
    const [cos, sin] = [Math.cos(port.angle), Math.sin(port.angle)]
    const { right, up } = ctx.basisOf(node)
    const out: Vec3 = [
      cos * right[0] + sin * up[0],
      cos * right[1] + sin * up[1],
      cos * right[2] + sin * up[2],
    ]
    const reach = reachAt(port)
    const at: Vec3 = [
      x + swing[0] + reach * out[0],
      y + swing[1] + reach * out[1],
      z + swing[2] + reach * out[2],
    ]
    return { at, out, swing }
  }
  const a = seen(link.edge.from, ids.from)
  const b = seen(link.edge.to, ids.to)
  if (!ctx.facingPorts) {
    const still = [...a.swing, ...b.swing].every((d) => Math.abs(d) < 1e-9)
    return still ? link.flat : shifted(link.flat, a.swing, b.swing)
  }
  if (!link.routed) return curveBetween(a.at, a.out, b.at, b.out, SEGMENTS.link)
  // a way around stays in the plane, with a bend into each port
  const [one, two] = link.ends!
  return shifted(link.flat, minus(a.at, one.at), minus(b.at, two.at))
}

/** The ribbon of a link along its points, turned to the camera. */
export function ribbonLink(link: Link, view: Basis, linkLine: FlatMaterial, wireframe: boolean) {
  const back = cross(view.right, view.up)
  const { kind } = link.edge
  const width = kind === 'tip' ? LINK.width * TIP.link : LINK.width
  const data = ribbonOf(linkPieces(link.points, kind), width, back)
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
    wire: { geometry: wire, material: linkLine },
  }
  link.mesh.geometry = wireframe ? wire : geometry
  part?.solid.geometry.destroy(true)
  part?.wire.geometry.destroy(true)
}
