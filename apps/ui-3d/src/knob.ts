// Changing a node by taking hold of its picture and the controls around it.
import { Vector3, type Pointer3DEvent, type View3D } from '@pixi/3d'
import type { Primitive } from '@wada-wada/graph'
import { Point } from 'pixi.js'
import { basis } from './basis.ts'
import { NODE, POINTER } from './config.ts'
import type { NodeKind } from './nodes/kind.ts'
import type { Scene } from './scene.ts'

/** What of a pointer event is used. */
type Pointer = { pointerId: number; global: { x: number; y: number } }

export interface KnobEvents {
  /** A value on the way, while it is being chosen. */
  preview(node: string, param: string, value: number): void
  /** The chosen value, once. */
  edit(node: string, param: string, value: number): void
  /** A property was chosen. */
  prop(node: string, prop: string, value: Primitive): void
  /** A button of the face was clicked, as the one of a clip that starts it. */
  button(node: string): void
}

/** A node held by a part of its face, with what it showed then and shows now. */
interface Held {
  kind: NodeKind
  /** The part of the face, or with `entry` the value named in the legend. */
  zone: string
  entry?: boolean
  id: string
  pointer: number
  down: { x: number; y: number }
  from: object
  values: object
}

/** The names of those that differ. */
const changed = (names: readonly string[], from: any, to: any) =>
  names.filter((name) => from[name] !== to[name])

/** The parameters that a kind has, in these values. */
const paramsOf = (kind: NodeKind, values: object) =>
  kind.named ? Object.keys(values) : kind.params

/** Where the disc of a node is on screen. It faces the camera, so it is round. */
export function discOf(view: View3D, scene: Scene, id: string) {
  const center = scene.centers.get(id)
  if (!center) return
  const { right } = basis(view.camera.quaternion)
  const to = (reach: number) =>
    view.worldToScreen(
      new Vector3(
        center.x + reach * right[0],
        center.y + reach * right[1],
        center.z + reach * right[2],
      ),
      new Point(),
    )
  const middle = to(0)
  const side = to(NODE.radius)
  if (!middle || !side) return
  return { middle, radius: Math.hypot(side.x - middle.x, side.y - middle.y) }
}

export function createKnob(view: View3D, scene: Scene, on: KnobEvents) {
  let held: Held | undefined
  /** The last press changed something, so it is no click. */
  let dragged = false

  /** Where a press is on a disc: the middle is 0,0 and the rim 1 away. */
  function onDisc(id: string, at: { x: number; y: number }) {
    const disc = discOf(view, scene, id)
    if (!disc) return
    const { middle, radius } = disc
    return { x: (at.x - middle.x) / radius, y: (at.y - middle.y) / radius }
  }

  /** Takes a press that is on the picture or a control of a node. */
  function press(id: string, event: Pointer3DEvent) {
    dragged = false
    if (event.button !== 0 || held) return false
    // only a node that shows its disc to the camera has a picture to take hold of
    const face = scene.upright(id) ? scene.faceOf(id) : undefined
    const at = face && onDisc(id, event.global)
    const zone = at && face.kind.zoneAt(at, scene.isChosen(id))
    if (!face || !zone) return false
    // so that the camera does not turn
    event.stopPropagation()
    take(face, id, zone, event)
    return true
  }

  function take(
    { kind, values }: { kind: NodeKind; values: object },
    id: string,
    zone: string,
    { pointerId, global }: Pointer,
    entry = false,
  ) {
    held = {
      kind,
      zone,
      entry,
      id,
      pointer: pointerId,
      down: { x: global.x, y: global.y },
      from: values,
      values,
    }
    scene.hold(id)
  }

  /** Takes a value by its name in the legend. */
  function pressEntry(id: string, param: string, event: Pointer) {
    dragged = false
    const face = scene.faceOf(id)
    if (held || !face || face.kind.info || face.off.has(param)) return
    take(face, id, param, event, true)
  }

  function move(event: Pointer3DEvent) {
    if (!held || event.pointerId !== held.pointer) return
    const { kind, zone, from, down, id } = held
    if (!dragged && Math.hypot(event.global.x - down.x, event.global.y - down.y) <= POINTER.slack)
      return
    dragged = true
    const by = { x: event.global.x - down.x, y: down.y - event.global.y }
    const values = held.entry
      ? kind.step(zone, from, by.y)
      : kind.drag(zone, from, by, scene.faceOf(id)?.off ?? new Set())
    for (const param of changed(paramsOf(kind, values), held.values, values))
      on.preview(id, param, (values as any)[param])
    held.values = values
    scene.setValues(id, values)
  }

  function release(event: Pointer) {
    if (!held || event.pointerId !== held.pointer) return
    const { kind, zone, entry, id, from, values } = held
    cancel()
    for (const param of changed(paramsOf(kind, values), from, values))
      on.edit(id, param, (values as any)[param])
    for (const prop of changed(kind.props, from, values)) on.prop(id, prop, (values as any)[prop])
    // the name of a value is no click, except the device of the output, the mode of a monitor, thru and autoplay
    if (
      dragged ||
      (entry && zone !== 'device' && zone !== 'mode' && zone !== 'thru' && zone !== 'autostart')
    )
      return
    if (zone === 'button') {
      // a click on a control is not one on the node: it does not select it, nor take the observed one away
      dragged = true
      on.button(id)
      return
    }
    const off = scene.faceOf(id)?.off ?? new Set<string>()
    const next = kind.click?.(zone, from, off)
    if (!next) return
    // a click on a control is not one on the node, also when it is off
    dragged = true
    scene.setValues(id, next)
    for (const prop of changed(kind.props, from, next)) on.prop(id, prop, (next as any)[prop])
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
    pressEntry,
    release,
    get dragged() {
      return dragged
    },
    cancel,
    /** The next click counts, whatever the last press did. */
    forget() {
      dragged = false
    },
  }
}
