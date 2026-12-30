// What each frame that the ticker draws took, and how long after the one before it came. The
// ticker's own times are of no use for it: its `deltaMS` is the fixed one of a recorded picture, and
// its `lastTime` is the one of the frame before.

import { UPDATE_PRIORITY, type Application } from 'pixi.js'

export interface Frame {
  /** When the frame began (ms of the page). */
  at: number
  /** Since the one before it began, in ms; none for the first. */
  gap: number
  /** From its beginning to the end of its drawing, in ms. */
  work: number
  /** The time of the scene at this frame, in ms: the steps of `deltaMS` that the frames had, from the first. */
  scene: number
}

/** Gives the way to be told of each frame after it is drawn, and to stop being told. A frame that the ticker skips is none. */
export function watchFrames(app: Application) {
  let began = 0
  let before = 0
  let scene = 0
  const calls = new Set<(frame: Frame) => void>()
  app.ticker.add(
    () => {
      before = began
      began = performance.now()
    },
    undefined,
    UPDATE_PRIORITY.INTERACTION,
  )
  app.ticker.add(
    (ticker) => {
      scene += ticker.deltaMS
      const frame = {
        at: began,
        gap: before ? began - before : 0,
        work: performance.now() - began,
        scene,
      }
      for (const call of calls) call(frame)
    },
    undefined,
    UPDATE_PRIORITY.UTILITY,
  )
  return (call: (frame: Frame) => void) => {
    calls.add(call)
    return () => void calls.delete(call)
  }
}
