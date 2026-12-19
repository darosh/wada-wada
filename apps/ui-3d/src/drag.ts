// Moving a node with the pointer: in the plane of the screen while held, and
// then into a free cell.
import { Plane, Vector3, type Pointer3DEvent, type View3D } from '@pixi/3d'
import { Point } from 'pixi.js'
import { basis } from './basis.ts'
import { POINTER } from './config.ts'
import { Floor } from './floor.ts'
import { cellsOf, centerOf, nearestFree, nearestShift } from './footprint.ts'
import { cellKey, fromWorld, type Hex } from './hex.ts'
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
  /** The floor that each member is going to, and where each started. */
  floors: Map<string, number>
  started: Map<string, number>
  /** The floor of the one that is held now. */
  floor: number
  /** The cells that nodes but those in hand cover, and the cells round those of a floor: no node leaves its cell while held. */
  taken: ReadonlySet<string>
  covers: Map<number, Map<string, Hex>>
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
    drop: (cells: ReadonlyMap<string, Hex>, floors: ReadonlyMap<string, number>) => void
    /** The floors that a node can be put on, and whether the camera is tilted enough to tell them apart. */
    levels: () => number[]
    tilted: () => boolean
    /** The floor that the camera is on: where a node goes when the floors cannot be told apart. */
    current: () => number
    /** It has arrived there, or was given up. */
    end: () => void
  },
) {
  let held: Held | undefined
  /** The last press ended a drag, so it is no click. */
  let dragged = false

  /**
   * Where a point is on a floor, as seen from the camera. The projection is orthographic,
   * so the same point of the screen is over a different cell on each floor.
   */
  function floorAt(at: Vector3, z: number) {
    const screen = view.worldToScreen(at, new Point())
    const plane = new Plane().setFromNormalAndCoplanarPoint(
      new Vector3(0, 0, 1),
      new Vector3(0, 0, z),
    )
    return (screen && view.screenToWorld(screen, plane)) ?? at
  }

  /**
   * The floor that the pointer is on. A node dragged beyond the cells that its floor has
   * is on the floor that has cells there, as seen from the camera.
   */
  function floorBehind(held: Held, at: Vector3) {
    if (!on.tilted()) return on.current()
    const levels = on.levels()
    const order = [
      held.floor,
      ...levels
        .filter((f) => f !== held.floor)
        .toSorted((a, b) => Math.abs(a - held.floor) - Math.abs(b - held.floor)),
    ]
    for (const floor of order) {
      let cover = held.covers.get(floor)
      if (!cover) {
        const own = scene.covered(undefined, floor)
        cover = Floor.around(own.length ? own : scene.covered())
        held.covers.set(floor, cover)
      }
      const flat = floorAt(at, scene.zOf(floor))
      if (cover.has(cellKey(fromWorld(flat.x, flat.y)))) return floor
    }
    return held.floor
  }

  /** The cells that nodes of any floor cover, but those of the nodes in hand: seen from above, nodes do not overlap. */
  function takenBut(members: readonly string[]) {
    const taken = new Set(scene.covered().map(cellKey))
    for (const member of members)
      for (const h of cellsOf(scene.cells.get(member)!, scene.widthOf(member)))
        taken.delete(cellKey(h))
    return taken
  }

  /**
   * The cells that the nodes are going to. The one in hand goes as a single node would,
   * to the cell nearest to the pointer, and the others follow it by as many cells.
   */
  function cellsBehind({ id, members, floor, taken }: Held, at: Vector3) {
    const flat = floorAt(at, scene.zOf(floor))
    const leader = nearestFree(flat, taken, scene.widthOf(id))
    if (members.length === 1) return new Map([[id, leader]])
    const origin = scene.cells.get(id)!
    const shift = nearestShift(
      members.map((m) => ({
        anchor: scene.cells.get(m)!,
        width: scene.widthOf(m),
        taken,
      })),
      { q: leader.q - origin.q, r: leader.r - origin.r },
      new Set(),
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
      floors: new Map(members.map((m) => [m, scene.floorOf(m)])),
      started: new Map(members.map((m) => [m, scene.floorOf(m)])),
      floor: scene.floorOf(id),
      taken: takenBut(members),
      covers: new Map(),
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
    held.floor = floorBehind(held, at)
    // the others keep their distance in floors from the one in hand
    const apart = held.floor - held.started.get(id)!
    held.floors = new Map(members.map((m) => [m, held!.started.get(m)! + apart]))
    held.cells = cellsBehind(held, at)
    scene.moveAll(held.at)
    floor.mark(
      [...held.cells].flatMap(([m, cell]) => cellsOf(cell, scene.widthOf(m))),
      scene.zOf(held.floor),
    )
  }

  function release(event: Pointer3DEvent) {
    if (!held || held.settling !== undefined || event.pointerId !== held.pointer) return
    if (!held.moved) {
      held = undefined
      return
    }
    held.settling = 0
    on.drop(held.cells, held.floors)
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
      const { at, cells, floors } = held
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
                  z: from.z + (scene.zOf(floors.get(m)!) - from.z) * eased,
                },
              ] as const
            }),
          ),
        )
        return
      }
      stop()
      scene.settleAll(cells, floors)
      on.end()
    },
    cancel: stop,
  }
}
