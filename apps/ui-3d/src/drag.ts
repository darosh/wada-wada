// Moving a node with the pointer: in the plane of the screen while held, and
// then into a free cell.
import { Plane, Vector3, type Pointer3DEvent, type View3D } from '@pixi/3d'
import { Point } from 'pixi.js'
import { basis } from './basis.ts'
import { POINTER } from './config.ts'
import type { Floor } from './floor.ts'
import { cellsOf, centerOf, nearestFree, nearestShift } from './footprint.ts'
import { cellKey, type Hex } from './hex.ts'
import type { Scene } from './scene.ts'

type Position = { x: number; y: number; z: number }

interface Held {
  /** The node under the pointer. */
  id: string
  /** All nodes that move with it, it included: the selected ones, when it is one of them. */
  members: string[]
  pointer: number
  down: { x: number; y: number }
  /** The plane of the screen through the node, and where on the node it was taken. */
  plane: Plane
  offset: Vector3
  /** Where each member is, in the world, and where each started. */
  at: Map<string, Position>
  from: Map<string, Position>
  /** The cell that each member is going to. */
  cells: Map<string, Hex>
  moved: boolean
  /** Since it was let go, in ms. */
  settling?: number
}

export function createDrag(
  view: View3D,
  scene: Scene,
  floor: Floor,
  on: {
    /** Nodes were let go over cells. */
    drop: (cells: ReadonlyMap<string, Hex>) => void
    /** It has arrived there, or was given up. */
    end: () => void
  },
) {
  let held: Held | undefined
  /** The last press ended a drag, so it is no click. */
  let dragged = false

  /** Where a point is on the floor, as seen from the camera. */
  function floorAt(at: Vector3) {
    const screen = view.worldToScreen(at, new Point())
    return (screen && view.screenToWorld(screen, new Plane(new Vector3(0, 0, 1), 0))) ?? at
  }

  /** The cells that the nodes are going to, with the one under the pointer behind `at`. */
  function cellsBehind({ id, members }: Held, at: Vector3) {
    const taken = new Set(scene.covered().map(cellKey))
    for (const member of members)
      for (const h of cellsOf(scene.cells.get(member)!, scene.widthOf(member)))
        taken.delete(cellKey(h))
    const flat = floorAt(at)
    if (members.length === 1) return new Map([[id, nearestFree(flat, taken, scene.widthOf(id))]])
    // the group keeps its shape: all of it is shifted by the same number of cells
    const origin = scene.cells.get(id)!
    const wanted = nearestFree(flat, new Set(), scene.widthOf(id))
    const shift = nearestShift(
      members.map((m) => ({ anchor: scene.cells.get(m)!, width: scene.widthOf(m) })),
      { q: wanted.q - origin.q, r: wanted.r - origin.r },
      taken,
    )
    return new Map(
      members.map((m) => {
        const anchor = scene.cells.get(m)!
        return [m, { q: anchor.q + shift.q, r: anchor.r + shift.r }] as const
      }),
    )
  }

  /** `group` is the nodes that go along: it counts when it has the one that is pressed. */
  function press(id: string, event: Pointer3DEvent, group: readonly string[] = [id]) {
    if (event.button !== 0 || held) return
    // so that the camera does not turn
    event.stopPropagation()
    dragged = false
    const center = scene.centers.get(id)!
    const { right, up } = basis(view.camera.quaternion)
    const back = new Vector3(...right).cross(new Vector3(...up))
    const plane = new Plane().setFromNormalAndCoplanarPoint(back, center)
    const hit = view.screenToWorld(event.global, plane)
    if (!hit) return
    const members = group.includes(id) ? group.filter((m) => scene.centers.has(m)) : [id]
    const from = new Map(members.map((m) => [m, { ...scene.centers.get(m)! }]))
    held = {
      id,
      members,
      pointer: event.pointerId,
      down: { x: event.global.x, y: event.global.y },
      plane,
      offset: new Vector3(hit.x - center.x, hit.y - center.y, hit.z - center.z),
      at: new Map([...from].map(([m, p]) => [m, { ...p }])),
      from,
      cells: new Map(members.map((m) => [m, scene.cells.get(m)!])),
      moved: false,
    }
  }

  function move(event: Pointer3DEvent) {
    if (!held || held.settling !== undefined || event.pointerId !== held.pointer) return
    const { down, plane, offset, id, members, from } = held
    if (
      !held.moved &&
      Math.hypot(event.global.x - down.x, event.global.y - down.y) <= POINTER.slack
    )
      return
    const hit = view.screenToWorld(event.global, plane)
    if (!hit) return
    held.moved = dragged = true
    const at = new Vector3(hit.x - offset.x, hit.y - offset.y, hit.z - offset.z)
    // all members go by as much as the one in hand
    const start = from.get(id)!
    const by = { x: at.x - start.x, y: at.y - start.y, z: at.z - start.z }
    held.at = new Map(
      members.map((m) => {
        const p = from.get(m)!
        return [m, { x: p.x + by.x, y: p.y + by.y, z: p.z + by.z }] as const
      }),
    )
    held.cells = cellsBehind(held, at)
    scene.moveAll(held.at)
    floor.mark([...held.cells].flatMap(([m, cell]) => cellsOf(cell, scene.widthOf(m))))
  }

  function release(event: Pointer3DEvent) {
    if (!held || held.settling !== undefined || event.pointerId !== held.pointer) return
    if (!held.moved) {
      held = undefined
      return
    }
    held.settling = 0
    on.drop(held.cells)
  }

  view.on('globalpointermove', move)
  view.on('pointerup', release)
  view.on('pointerupoutside', release)
  view.on('pointercancel', release)

  const stop = () => {
    held = undefined
    floor.mark()
  }
  return {
    press,
    /** A node is off the grid, or about to be: the scene must not be rebuilt. */
    get busy() {
      return held !== undefined
    },
    get dragged() {
      return dragged
    },
    /** Moves a node that was let go on towards its cell. */
    tick(ms: number) {
      if (held?.settling === undefined) return
      const { at, cells } = held
      held.settling += ms
      const t = Math.min(1, held.settling / POINTER.snap)
      if (t < 1) {
        const eased = 1 - (1 - t) ** 3
        scene.moveAll(
          new Map(
            [...cells].map(([m, cell]) => {
              const to = centerOf(cell, scene.widthOf(m))
              const from = at.get(m)!
              return [
                m,
                {
                  x: from.x + (to.x - from.x) * eased,
                  y: from.y + (to.y - from.y) * eased,
                  z: from.z * (1 - eased),
                },
              ] as const
            }),
          ),
        )
        return
      }
      stop()
      scene.settleAll(cells)
      on.end()
    },
    cancel: stop,
  }
}
