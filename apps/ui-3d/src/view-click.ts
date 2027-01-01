// What a click in the 3D view means, apart from the view's own state.

import { Plane, Vector3 } from '@pixi/3d'
import { Point } from 'pixi.js'
import type { Vec3 } from './line.ts'
import { groupsOf } from './group.ts'
import { fromWorld } from './hex.ts'
import type { ViewState } from './hud-text.ts'

/** The cell of the floor at height `z` under a point of the screen. */
export function cellUnder(
  view: { screenToWorld(at: Point, plane: Plane): { x: number; y: number } | null | undefined },
  at: Point,
  z: number,
) {
  const plane = new Plane().setFromNormalAndCoplanarPoint(
    new Vector3(0, 0, 1),
    new Vector3(0, 0, z),
  )
  const flat = view.screenToWorld(at, plane)
  return flat ? fromWorld(flat.x, flat.y) : undefined
}

/** Ctrl + Shift: the whole group joins the selection, or all leave if all were in it. */
export function joinGroup(
  state: ViewState | undefined,
  id: string,
  select: (id: string, add: boolean) => void,
): boolean {
  const members = state ? groupsOf(state.graph).find((ids) => ids.includes(id)) : undefined
  if (!members) return false
  const chosen = state?.selected ?? []
  const missing = members.filter((m) => !chosen.includes(m))
  for (const m of missing.length ? missing : members) select(m, true)
  return true
}

/** Where a point of the world is on the screen, if it is in sight. */
export const projector =
  (view: { worldToScreen(at: Vector3, out: Point): Point | null | undefined }) =>
  ([x, y, z]: Vec3) => {
    const point = view.worldToScreen(new Vector3(x, y, z), new Point())
    return point ? { x: point.x, y: point.y } : undefined
  }
