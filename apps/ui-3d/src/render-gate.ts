// When the picture is drawn. Pixi draws it every frame, which costs a core and more for a picture
// that does not change. Here it is drawn at once while something goes on, and otherwise seldom, so
// that what was missed shows within a moment and is not stuck.

import { UPDATE_PRIORITY, type Application } from 'pixi.js'

/** How long the picture is drawn every frame after the last thing that went on. */
const AWAKE = 1500
/** Between two drawings while a ring turns, and while nothing goes on. */
const TURNING = 1000 / 30
const RESTING = 500
/** How often the application ticks while nothing goes on: a wake takes it back to every frame. */
const IDLE_FPS = 10

/** What decides how often it is drawn. */
interface Watch {
  /** The camera, and the glides that move what is seen: when one changes, the picture does. */
  camera: { position: Vec3; quaternion: Quat; zoom: number; fov: number; near: number }
  glides: readonly { value: number }[]
  /** Whether something goes on that changes the picture all the time, as playing does. */
  busy: () => boolean
  /** Whether a recorded picture is drawn: it is, at the rate that its frames are due. */
  recorded?: () => boolean
}

type Vec3 = { x: number; y: number; z: number }
type Quat = { x: number; y: number; z: number; w: number }

/**
 * Takes the drawing off the ticker of the application and puts a gated one in its place.
 * Returns `wake`, to call when something changes the picture.
 */
export function gateRender(
  app: Application,
  /** What changes by itself, as a ring that turns, which is drawn less often; and what is drawn again. */
  scene: () => { busy(): boolean; changes: number },
  { camera, glides, busy, recorded }: Watch,
) {
  const looks = watching(() => {
    const { position: p, quaternion: q, zoom, fov, near } = camera
    return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, zoom, fov, near, ...glides.map((g) => g.value)]
  })
  let awakeUntil = 0
  let drawn = 0
  let seen = scene().changes
  const wake = (ms = AWAKE) => {
    awakeUntil = Math.max(awakeUntil, performance.now() + ms)
    app.ticker.maxFPS = 0
  }
  // oxlint-disable-next-line typescript/unbound-method -- it is removed as it was added, with `app`
  app.ticker.remove(app.render, app)
  app.ticker.add(
    () => {
      const now = performance.now()
      if (recorded?.()) {
        // a recorded picture is drawn every time that it is due, still or not: its frames are all there are of it
        app.ticker.maxFPS = 0
        drawn = now
        app.render()
        return
      }
      const moved = scene().changes
      if (looks() || moved !== seen || busy()) wake()
      seen = moved
      const resting = now >= awakeUntil
      const turning = resting && scene().busy()
      // nothing goes on: the ticks, which move what is not moving, are seldom too
      app.ticker.maxFPS = resting && !turning ? IDLE_FPS : 0
      const wait = !resting ? 0 : turning ? TURNING : RESTING
      if (now - drawn < wait) return
      drawn = now
      app.render()
    },
    undefined,
    UPDATE_PRIORITY.LOW,
  )
  // what the user does is seen at once, and for a moment after
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart'])
    app.canvas.addEventListener(type, () => wake(), { passive: true })
  for (const type of ['keydown', 'keyup']) addEventListener(type, () => wake(), { passive: true })
  return wake
}

/** Says whether what `read` gives is other than the last time it was asked. */
export function watching(read: () => readonly number[]) {
  let last = ''
  return () => {
    const now = read().join(' ')
    const changed = now !== last
    last = now
    return changed
  }
}

/** Each of these methods (their names, with spaces between) wakes the drawing first. */
export function waking<T extends object>(methods: T, names: string, wake: () => void) {
  for (const name of names.split(' ') as (keyof T)[]) {
    const method = methods[name] as (...args: unknown[]) => unknown
    ;(methods as Record<keyof T, unknown>)[name] = (...args: unknown[]) => {
      wake()
      return method(...args)
    }
  }
  return methods
}
