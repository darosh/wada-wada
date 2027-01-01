// A render of the picture: the frames are made by hand, one of the video each, and what the view does by the wall clock is not done.
import { renderMode } from './render-mode.ts'
import type { View } from './view-type.ts'

/** Tells whether the boxes are being built, and passes it on: `waiting` is given to the sync of the boxes. */
export function buildingOf(pass: ((on: boolean) => void) | undefined) {
  let on = false
  return {
    on: () => on,
    waiting: (now: boolean) => {
      on = now
      pass?.(now)
    },
  }
}

/** The frame rate in the corner: written again every half second of the time of the frames, and the rate of the video in a render. */
export function createRateCorner(ticker: { FPS: number }, hud: { fps(rate: number): void }) {
  const rateNow = () => renderMode.fps ?? Math.round(ticker.FPS)
  const write = (rate: number) => hud.fps(rate)
  write(rateNow())
  /** Since the frame rate was last written. */
  let since = 0
  return {
    tick(deltaMS: number) {
      since += deltaMS
      if (since < 500) return
      since = 0
      write(rateNow())
    },
    /** The rate is written now, and counted again from here. */
    reset(rate: number) {
      since = 0
      write(rate)
    },
  }
}

/** What a render takes hold of: the canvas, the frames by hand, whether the boxes are built, the corner, and `setShape`. */
export function createRenderControl(
  canvas: HTMLCanvasElement,
  steps: { begin(): void; frame(warm?: boolean): void; end(): void },
  building: { on(): boolean },
  corner: { reset(fps: number): void },
  setShape: View['setShape'],
): Pick<View, 'beginRender' | 'renderFrame' | 'endRender'> {
  return {
    async beginRender(shape, fps) {
      renderMode.unlimited = true
      renderMode.fps = fps
      corner.reset(fps)
      setShape({ ...shape, fps })
      steps.begin()
      // what is asked for is built, and the frames that come before the first let it come to rest
      for (let i = 0; i < 2; i++) steps.frame(true)
      // a timer, not a frame of the browser: a page that is hidden gets none
      for (let waited = 0; building.on() && waited < 60_000; waited += 20)
        await new Promise((done) => setTimeout(done, 20))
      for (let i = 0; i < 2; i++) steps.frame(true)
    },
    renderFrame() {
      steps.frame()
      return canvas
    },
    endRender() {
      steps.end()
      renderMode.unlimited = false
      renderMode.fps = undefined
      setShape(undefined)
    },
  }
}
