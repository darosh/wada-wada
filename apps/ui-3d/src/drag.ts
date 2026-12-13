// Moving a node with the pointer: in the plane of the screen while held, and
// then into a free cell.
import { Plane, Vector3, type Pointer3DEvent, type View3D } from '@pixi/3d'
import { Point } from 'pixi.js'
import { basis } from './basis.ts'
import { POINTER } from './config.ts'
import type { Floor } from './floor.ts'
import { cellsOf, centerOf, nearestFree } from './footprint.ts'
import { cellKey, type Hex } from './hex.ts'
import type { Scene } from './scene.ts'

type Position = { x: number; y: number; z: number }

interface Held {
  id: string
  pointer: number
  down: { x: number; y: number }
  /** The plane of the screen through the node, and where on the node it was taken. */
  plane: Plane
  offset: Vector3
  at: Position
  cell: Hex
  moved: boolean
  /** Since it was let go, in ms. */
  settling?: number
}

export function createDrag(
  view: View3D,
  scene: Scene,
  floor: Floor,
  on: {
    /** A node was let go over a cell. */
    drop: (id: string, cell: Hex) => void
    /** It has arrived there, or was given up. */
    end: () => void
  },
) {
  let held: Held | undefined
  /** The last press ended a drag, so it is no click. */
  let dragged = false

  /** The free cell behind a point, as seen from the camera. */
  function cellBehind(id: string, at: Vector3) {
    const screen = view.worldToScreen(at, new Point())
    const flat = screen && view.screenToWorld(screen, new Plane(new Vector3(0, 0, 1), 0))
    const taken = new Set(scene.covered(id).map(cellKey))
    return nearestFree(flat ?? at, taken, scene.widthOf(id))
  }

  function press(id: string, event: Pointer3DEvent) {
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
    held = {
      id,
      pointer: event.pointerId,
      down: { x: event.global.x, y: event.global.y },
      plane,
      offset: new Vector3(hit.x - center.x, hit.y - center.y, hit.z - center.z),
      at: { ...center },
      cell: scene.cells.get(id)!,
      moved: false,
    }
  }

  function move(event: Pointer3DEvent) {
    if (!held || held.settling !== undefined || event.pointerId !== held.pointer) return
    const { down, plane, offset, id } = held
    if (
      !held.moved &&
      Math.hypot(event.global.x - down.x, event.global.y - down.y) <= POINTER.slack
    )
      return
    const hit = view.screenToWorld(event.global, plane)
    if (!hit) return
    held.moved = dragged = true
    const at = new Vector3(hit.x - offset.x, hit.y - offset.y, hit.z - offset.z)
    held.at = { x: at.x, y: at.y, z: at.z }
    held.cell = cellBehind(id, at)
    scene.moveTo(id, held.at)
    floor.mark(cellsOf(held.cell, scene.widthOf(id)))
  }

  function release(event: Pointer3DEvent) {
    if (!held || held.settling !== undefined || event.pointerId !== held.pointer) return
    if (!held.moved) {
      held = undefined
      return
    }
    held.settling = 0
    on.drop(held.id, held.cell)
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
      const { id, at, cell } = held
      held.settling += ms
      const t = Math.min(1, held.settling / POINTER.snap)
      if (t < 1) {
        const eased = 1 - (1 - t) ** 3
        const to = centerOf(cell, scene.widthOf(id))
        scene.moveTo(id, {
          x: at.x + (to.x - at.x) * eased,
          y: at.y + (to.y - at.y) * eased,
          z: at.z * (1 - eased),
        })
        return
      }
      stop()
      scene.settle(id, cell)
      on.end()
    },
    cancel: stop,
  }
}
