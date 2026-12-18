// What of the view is at a place of the screen.
import type { View3D } from '@pixi/3d'
import { BALL, GRID, NODE } from './config.ts'
import { discOf } from './knob.ts'
import { linkAt } from './pick.ts'
import type { Scene } from './scene.ts'
import type { Vec3 } from './line.ts'

type Point = { x: number; y: number }

export type Target =
  /** A node, and the part of its face that is there, if any. */
  { node: string; zone?: string } | { link: string } | { legend: string } | undefined

/** The node at a place, the closest to the camera if more than one is. */
function nodeAt(view: View3D, scene: Scene, at: Point) {
  const camera = view.camera.position
  let found: Target
  let closest = Infinity
  for (const [id, center] of scene.centers) {
    const disc = scene.shown(id) ? discOf(view, scene, id) : undefined
    if (!disc) continue
    const x = (at.x - disc.middle.x) / disc.radius
    const y = (at.y - disc.middle.y) / disc.radius
    // a wide node reaches to each side before it is round
    const beyond = Math.max(0, Math.abs(x) - scene.halfOf(id) / NODE.radius)
    // as far as its ball, which is what is clicked; a tip is all of its rectangle
    if (scene.isTip(id)) {
      if (Math.abs(x) > (GRID.cell * Math.sqrt(3)) / 2 / NODE.radius) continue
      if (Math.abs(y) > GRID.cell / 2 / NODE.radius) continue
    } else if (Math.hypot(beyond, y) > BALL.radius / NODE.radius) continue
    const far = Math.hypot(center.x - camera.x, center.y - camera.y, center.z - camera.z)
    if (far >= closest) continue
    closest = far
    const upright = scene.upright(id)
    const zone = !upright
      ? undefined
      : scene.keyOf(id, { x, y }) !== undefined
        ? 'key'
        : scene.faceOf(id)?.kind.zoneAt({ x, y }, scene.isChosen(id))
    found = { node: id, zone }
  }
  return found
}

export function targetAt(
  view: View3D,
  scene: Scene,
  at: Point,
  project: (point: Vec3) => Point | undefined,
): Target {
  const node = nodeAt(view, scene, at)
  if (node) return node
  const link = linkAt(at, scene.paths(), project)
  if (link !== undefined) return { link }
}
