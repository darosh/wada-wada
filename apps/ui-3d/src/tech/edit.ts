// Changing a param of a box by taking hold of its line and dragging sideways.
import type { Pointer3DEvent, View3D } from '@pixi/3d'
import { POINTER, TECH } from '../config.ts'
import type { Vec3 } from '../line.ts'
import { scaleOf } from '../nodes/gain.ts'
import type { TechScene } from './scene.ts'

/** The value after a drag of `pixels` to the right: the top of its scale is `TECH.drag` pixels. */
export function dragged(from: { value: number; min?: number; max?: number }, pixels: number) {
  const next = from.value + (pixels * scaleOf(from.value)) / TECH.drag
  const clamped = Math.min(from.max ?? Infinity, Math.max(from.min ?? -Infinity, next))
  return Number(clamped.toPrecision(3))
}

export interface TechEvents {
  preview(node: string, param: string, value: number): void
  edit(node: string, param: string, value: number): void
}

export function createTechEdit(
  view: View3D,
  scene: TechScene,
  on: TechEvents,
  project: (at: Vec3) => { x: number; y: number } | undefined,
) {
  let held:
    | {
        id: string
        name: string
        pointer: number
        down: number
        from: ReturnType<TechScene['paramOf']>
        value?: number
      }
    | undefined
  let moved = false

  /** Takes a press that is on the line of a param. */
  function press(id: string, event: Pointer3DEvent) {
    moved = false
    if (event.button !== 0 || held) return false
    const name = scene.rowAt(id, event.global, project)
    const from = name === undefined ? undefined : scene.paramOf(id, name)
    if (name === undefined || !from || scene.isLocked(id, name)) return false
    // so that the camera does not turn
    event.stopPropagation()
    held = { id, name, pointer: event.pointerId, down: event.global.x, from }
    scene.hold(id)
    return true
  }

  function move(event: Pointer3DEvent) {
    if (!held || event.pointerId !== held.pointer) return
    const by = event.global.x - held.down
    if (!moved && Math.abs(by) <= POINTER.slack) return
    moved = true
    held.value = dragged(held.from!, by)
    scene.showValue(held.id, held.name, held.value)
    on.preview(held.id, held.name, held.value)
  }

  function release(event: { pointerId: number }) {
    if (!held || event.pointerId !== held.pointer) return
    const { id, name, value } = held
    cancel()
    if (moved && value !== undefined) on.edit(id, name, value)
  }

  function cancel() {
    held = undefined
    scene.hold()
  }

  view.on('globalpointermove', move)
  view.on('pointerup', release)
  view.on('pointerupoutside', release)
  view.on('pointercancel', release)

  return {
    press,
    cancel,
    get dragged() {
      return moved
    },
  }
}
