// Playing the keys of a keyboard of the graph with the pointer.
import type { Pointer3DEvent, View3D } from '@pixi/3d'
import { discOf } from './knob.ts'
import type { Scene } from './scene.ts'

export function createPiano(
  view: View3D,
  scene: Scene,
  on: { play(node: string, note: number): void; release(node: string, note: number): void },
) {
  /** The pointer that is down on a keyboard, and the note it holds, if any. */
  let held: { id: string; pointer: number; note?: number } | undefined
  /** The last press was on a key, so it is no click. */
  let played = false

  /** The key of a keyboard at a place of the screen. */
  function keyOf(id: string, at: { x: number; y: number }) {
    const disc = scene.upright(id) ? discOf(view, scene, id) : undefined
    if (!disc) return
    const { middle, radius } = disc
    return scene.keyOf(id, { x: (at.x - middle.x) / radius, y: (at.y - middle.y) / radius })
  }

  function sound(note?: number) {
    if (!held || held.note === note) return
    if (held.note !== undefined) on.release(held.id, held.note)
    held.note = note
    scene.hit(held.id, note)
    if (note !== undefined) on.play(held.id, note)
  }

  function cancel() {
    sound()
    held = undefined
  }

  /** Takes a press that is on a key. */
  function press(id: string, event: Pointer3DEvent) {
    played = false
    if (event.button !== 0 || held) return false
    const note = keyOf(id, event.global)
    if (note === undefined) return false
    // so that the camera does not turn
    event.stopPropagation()
    played = true
    held = { id, pointer: event.pointerId }
    sound(note)
    return true
  }

  const release = (event: Pointer3DEvent) => {
    if (event.pointerId === held?.pointer) cancel()
  }
  view.on('globalpointermove', (event) => {
    if (event.pointerId === held?.pointer) sound(keyOf(held.id, event.global))
  })
  view.on('pointerup', release)
  view.on('pointerupoutside', release)
  view.on('pointercancel', release)

  return {
    press,
    cancel,
    /** The keyboard that is being played. */
    get id() {
      return held?.id
    },
    get played() {
      return played
    },
    forget() {
      played = false
    },
  }
}
