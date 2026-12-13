// Which link is under the pointer. Cables are thin, so this is measured on screen.
import { POINTER } from './config.ts'
import type { Vec3 } from './line.ts'

type Point = { x: number; y: number }

/** The id of the path that passes closest to a point of the screen, if near enough. */
export function linkAt(
  at: Point,
  paths: Iterable<[string, Vec3[]]>,
  project: (point: Vec3) => Point | undefined,
) {
  let found: string | undefined
  let best = POINTER.linkReach
  for (const [id, points] of paths) {
    let before: Point | undefined
    for (const point of points) {
      const here = project(point)
      if (before && here) {
        const [dx, dy] = [here.x - before.x, here.y - before.y]
        const square = dx * dx + dy * dy
        const along = (at.x - before.x) * dx + (at.y - before.y) * dy
        const t = square ? Math.max(0, Math.min(1, along / square)) : 0
        const off = Math.hypot(at.x - before.x - t * dx, at.y - before.y - t * dy)
        if (off < best) [found, best] = [id, off]
      }
      before = here
    }
  }
  return found
}
