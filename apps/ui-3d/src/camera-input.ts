// What the pointer and the wheel do to the camera: pan, zoom under the pointer, and the floor.
import type { Pointer3DEvent, View3D } from '@pixi/3d'
import type { Glide } from './ease.ts'
import { CAMERA, MOTION, TILT } from './config.ts'
import { grabShift, zoomAt, type Ndc, type Rig } from './camera-math.ts'
import { slopeOf } from './view-math.ts'
import type { Scene } from './scene.ts'

/** What the input needs of the camera that it moves. */
export interface CameraHost {
  view: View3D
  canvas: HTMLCanvasElement
  scene: Scene
  /** What the camera looks at, or nothing while it has not been made. */
  target: () => { x: number; y: number } | undefined
  floorZ: Glide
  tilt: Glide
  yaw: Glide
  /** The distance of the reference lens: see `reach` of a `Rig`. */
  reach: { value: number; max: number }
  /** How many times further than `reach` the camera is, and its field of view, for the tilt. */
  dolly: () => number
  lens: () => number
  currentFloor: () => number
  /** The user steers the camera. */
  steer: () => void
  wake: () => void
}

export function cameraInput(host: CameraHost) {
  const { view, canvas, scene, floorZ, tilt, yaw, reach } = host

  /** The camera as `camera-math.ts` has it. */
  const rigNow = (at: { x: number; y: number }): Rig => ({
    x: at.x,
    y: at.y,
    z: floorZ.value,
    reach: reach.value * host.dolly(),
    tilt: Math.min(tilt.value, TILT.limit),
    yaw: yaw.value,
    fov: host.lens(),
  })
  const ndcOf = (p: { x: number; y: number }): Ndc => ({
    x: (2 * p.x) / view.width - 1,
    y: 1 - (2 * p.y) / view.height,
  })

  /**
   * Pans the camera by a move of the pointer on the screen: the floor that was under the
   * pointer stays under it. Floors are not changed by this, the panel and the arrows do that.
   */
  function panBy(from: { x: number; y: number }, to: { x: number; y: number }) {
    const target = host.target()
    if (!target) return
    host.steer()
    const shift = grabShift(rigNow(target), ndcOf(from), ndcOf(to), view.width / view.height)
    if (shift) {
      target.x += shift.x
      target.y += shift.y
      return
    }
    // a point above the horizon: only along the screen
    const turned = (yaw.value * Math.PI) / 180
    const perPixel = (2 * reach.value * slopeOf(CAMERA.fov)) / view.height
    target.x -= (to.x - from.x) * perPixel * Math.cos(turned)
    target.y -= (to.x - from.x) * perPixel * Math.sin(turned)
  }

  /** The wheel: closer to the floor under the pointer, or with Shift to another floor. */
  let wheeled = 0
  canvas.addEventListener('wheel', (event) => {
    host.steer()
    const target = host.target()
    if (!target) return
    const zoom = CAMERA.zoom
    const unit = event.deltaMode === 1 ? zoom.line : event.deltaMode === 2 ? zoom.page : 1
    // with Shift some systems turn a wheel into a sideways one
    const delta = (event.shiftKey ? event.deltaY || event.deltaX : event.deltaY) * unit
    if (event.shiftKey) {
      wheeled += delta
      const steps = Math.trunc(wheeled / CAMERA.notch)
      if (!steps) return
      wheeled -= steps * CAMERA.notch
      const used = [...scene.cells.keys()].map((id) => scene.floorOf(id))
      const wanted = host.currentFloor() - Math.sign(steps)
      const n = Math.min(Math.max(0, ...used) + 1, Math.max(Math.min(0, ...used) - 1, wanted))
      floorZ.to(scene.zOf(n), MOTION.floor)
      host.wake()
      return
    }
    const box = canvas.getBoundingClientRect()
    const at = ndcOf({ x: event.clientX - box.left, y: event.clientY - box.top })
    const factor = zoom.base ** (delta * zoom.perUnit * (event.ctrlKey ? zoom.pinch : 1))
    const k = host.dolly()
    const next = zoomAt(rigNow(target), at, factor, view.width / view.height, {
      min: CAMERA.minDistance * k,
      max: reach.max * k,
    })
    target.x = next.x
    target.y = next.y
    reach.value = next.reach / k
    host.wake()
  })

  let panning: { pointer: number; x: number; y: number } | undefined
  view.on('pointerdown', (event) => {
    if (event.button === 0)
      panning = { pointer: event.pointerId, x: event.global.x, y: event.global.y }
  })
  view.on('globalpointermove', (event) => {
    if (!panning || event.pointerId !== panning.pointer) return
    panBy(panning, event.global)
    panning.x = event.global.x
    panning.y = event.global.y
  })
  const unpan = (event: Pointer3DEvent) => {
    if (event.pointerId === panning?.pointer) panning = undefined
  }
  view.on('pointerup', unpan)
  view.on('pointerupoutside', unpan)
  view.on('pointercancel', unpan)
}
