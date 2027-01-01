// What the pointer and the wheel do to the camera: pan, zoom under the pointer, and the floor.
import type { Pointer3DEvent, View3D } from '@pixi/3d'
import type { Glide } from './ease.ts'
import { CAMERA, MOTION, ORBIT, TILT } from './config.ts'
import type { Aim, Gimbal } from './gimbal.ts'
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
  /** The gimbal that follows the hand, and the camera as it is. */
  gimbal: Gimbal
  /** The user steers the camera. */
  steer: () => void
  /** The camera is being recorded: the hand is followed with a gimbal. */
  recorded: () => boolean
  wake: () => void
}

export function cameraInput(host: CameraHost) {
  const { view, canvas, scene, floorZ, tilt, yaw, reach } = host

  /** The camera as `camera-math.ts` has it. */
  /** What the hand moves: the goal of the gimbal, which is the camera itself when there is none. */
  const aimed = (): Aim | undefined => {
    const at = host.target()
    return at && host.gimbal.aim({ x: at.x, y: at.y, reach: reach.value })
  }
  const rigNow = (at: Aim): Rig => ({
    x: at.x,
    y: at.y,
    z: floorZ.value,
    reach: at.reach * host.dolly(),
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
    host.steer()
    host.gimbal.interrupt()
    const target = aimed()
    if (!target) return
    const shift = grabShift(rigNow(target), ndcOf(from), ndcOf(to), view.width / view.height)
    if (shift) {
      target.x += shift.x
      target.y += shift.y
      return
    }
    // a point above the horizon: only along the screen
    const turned = (yaw.value * Math.PI) / 180
    const perPixel = (2 * target.reach * slopeOf(CAMERA.fov)) / view.height
    target.x -= (to.x - from.x) * perPixel * Math.cos(turned)
    target.y -= (to.x - from.x) * perPixel * Math.sin(turned)
  }

  /** The wheel: closer to the floor under the pointer, or with Shift to another floor. */
  let wheeled = 0
  canvas.addEventListener('wheel', (event) => {
    host.steer()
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
    host.gimbal.interrupt()
    const target = aimed()
    if (!target) return
    const box = canvas.getBoundingClientRect()
    const at = ndcOf({ x: event.clientX - box.left, y: event.clientY - box.top })
    const raw = zoom.base ** (delta * zoom.perUnit * (event.ctrlKey ? zoom.pinch : 1))
    // a fast pinch must not cross the whole range in one event
    const factor = Math.min(zoom.limit, Math.max(1 / zoom.limit, raw))
    const k = host.dolly()
    const next = zoomAt(rigNow(target), at, factor, view.width / view.height, {
      min: CAMERA.minDistance * k,
      max: reach.max * k,
    })
    target.x = next.x
    target.y = next.y
    target.reach = next.reach / k
    host.wake()
  })

  /**
   * Turns the camera about what it looks at, by degrees of yaw and of tilt: at once, as the hand
   * moves, or by `ms` to glide there, as the keys do. The tilt stays between the top and the limit.
   */
  function orbitBy(yawBy: number, tiltBy: number, ms = 0) {
    host.steer()
    const wanted = Math.min(TILT.limit, Math.max(0, tilt.target + tiltBy))
    const turned = yaw.target + yawBy
    if (host.recorded()) {
      yaw.follow(turned, CAMERA.gimbal)
      if (tiltBy) tilt.follow(wanted, CAMERA.gimbal)
    } else if (ms > 0) {
      yaw.to(turned, { ms, ease: MOTION.turn.ease })
      if (tiltBy) tilt.to(wanted, { ms, ease: MOTION.turn.ease })
    } else {
      yaw.jump(turned)
      if (tiltBy) tilt.jump(wanted)
    }
    host.wake()
  }

  /** The camera comes closer (by below 1) or goes further, by a share of the distance, with a glide. */
  function dollyBy(by: number) {
    host.steer()
    const target = aimed()
    if (!target) return
    host.gimbal.nudge(MOTION.zoom.ms)
    target.reach = Math.min(reach.max, Math.max(CAMERA.minDistance, target.reach * by))
    host.wake()
  }

  /** The camera goes along the screen (right) and away along the floor (up), by shares of the height that it sees. */
  function panKey(right: number, up: number) {
    host.steer()
    const target = aimed()
    if (!target) return
    host.gimbal.nudge(MOTION.pan.ms)
    const step = 2 * target.reach * slopeOf(CAMERA.fov) * ORBIT.pan
    const turned = (yaw.value * Math.PI) / 180
    const [sin, cos] = [Math.sin(turned), Math.cos(turned)]
    target.x += (right * cos - up * sin) * step
    target.y += (right * sin + up * cos) * step
    host.wake()
  }

  /** The camera looks at a point of the floor, with a glide: the distance and the angles stay. */
  function lookAt(x: number, y: number) {
    host.steer()
    const target = aimed()
    if (!target) return
    host.gimbal.nudge(MOTION.pan.ms)
    // recorded, a far node is not flown to fast: the settle grows with the distance, in views
    const at = host.target()
    if (at && host.recorded()) {
      const far = Math.hypot(x - at.x, y - at.y) / reach.value
      host.gimbal.slowTo(Math.min(CAMERA.lookMax, CAMERA.lookPace * far * 1000))
    }
    target.x = x
    target.y = y
    host.wake()
  }

  let panning: { pointer: number; x: number; y: number; orbit: boolean } | undefined
  view.on('pointerdown', (event) => {
    if (event.button === 0)
      panning = {
        pointer: event.pointerId,
        x: event.global.x,
        y: event.global.y,
        // Shift and drag turns the camera, as the arrows do
        orbit: event.shiftKey,
      }
  })
  view.on('globalpointermove', (event) => {
    if (!panning || event.pointerId !== panning.pointer) return
    if (panning.orbit) {
      orbitBy(
        -(event.global.x - panning.x) * ORBIT.perPixel,
        -(event.global.y - panning.y) * ORBIT.perPixel,
      )
    } else panBy(panning, event.global)
    panning.x = event.global.x
    panning.y = event.global.y
  })
  const unpan = (event: Pointer3DEvent) => {
    if (event.pointerId === panning?.pointer) panning = undefined
  }
  view.on('pointerup', unpan)
  view.on('pointerupoutside', unpan)
  view.on('pointercancel', unpan)

  return {
    /** The arrows: a step of the yaw to the right (1) or the left (-1). */
    turn: (by: 1 | -1) => orbitBy(by * ORBIT.step, 0, MOTION.turn.ms),
    /** The arrows: closer (1) or further (-1). */
    dolly: (by: 1 | -1) => dollyBy(ORBIT.dolly ** -by),
    /** Mod and the arrows: a step to the right (1) or left (-1), and away (1) or toward (-1). */
    pan: (right: -1 | 0 | 1, up: -1 | 0 | 1) => panKey(right, up),
    lookAt,
  }
}
