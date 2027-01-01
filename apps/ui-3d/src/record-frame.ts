// The frames of a picture that is recorded: the shape of the view, and the time that goes by in frames.
import { Ticker, UPDATE_PRIORITY, type Application } from 'pixi.js'

export interface Shape {
  width: number
  height: number
  fps?: number
}

/**
 * What a view needs to be recorded: it takes the shape of a picture, and its frames are on a
 * schedule of their own.
 */
export function createRecordFrame(
  app: Application,
  element: HTMLElement,
  panel: { pin(on: boolean): void },
) {
  let shape: Shape | undefined
  /** The time between the frames of a recorded picture, in ms. */
  const frameMs = () => 1000 / (shape?.fps ?? 30)
  // the time of a recorded picture goes by its frames: each is one frame of the video later than the
  // one before, as the screen was late or early. This runs before all that moves by `deltaMS`.
  app.ticker.add(
    (ticker) => {
      if (!shape) return
      // as many frames of the video as there were between this one and the one before: the time of the
      // scene is the time that goes by, in whole frames, and the sound is of that time
      ticker.deltaMS = Math.max(1, Math.round(ticker.elapsedMS / frameMs())) * frameMs()
      ticker.deltaTime = ticker.deltaMS * Ticker.targetFPMS
    },
    undefined,
    UPDATE_PRIORITY.INTERACTION,
  )
  // The frames of a recorded picture are drawn on a schedule of their own: one is due every
  // 33.3 ms from the one before, and the first refresh of the screen that is at it, or just short of
  // it, draws it. The limit of the ticker (`maxFPS`) cannot do it: it counts from a frame that was
  // drawn late, and so draws one early after, and the frames come 17 ms and 50 ms apart, in turns.
  let due = 0
  const update = app.ticker.update.bind(app.ticker)
  /** A render: the frames are made by hand, and the ticker of the browser makes none. */
  let stepped: { n: number } | undefined
  app.ticker.update = (time = performance.now()) => {
    if (stepped) return
    if (shape) {
      if (time + 4 < due) return
      // on its schedule: the next is a frame after this one is due; the first, or one that fell behind, starts it again
      due = due && time - due < frameMs() ? due + frameMs() : time + frameMs()
    } else due = 0
    update(time)
  }
  const baseResolution = app.renderer.resolution
  /** Fits the box of the shape in the window, as large as it goes: it touches the window on one side at least. */
  const fit = () => {
    const { style } = element
    if (!shape) {
      style.inset = style.left = style.top = style.width = style.height = ''
      app.renderer.resize(element.clientWidth, element.clientHeight, baseResolution)
      return
    }
    const scale = Math.min(innerWidth / shape.width, innerHeight / shape.height)
    // the width in whole pixels, and the height to the pixels of the shape, so the file is of its size
    const width = Math.floor(shape.width * scale)
    const height = (shape.height * width) / shape.width
    Object.assign(style, {
      inset: 'auto',
      left: `${Math.floor((innerWidth - width) / 2)}px`,
      top: `${Math.floor((innerHeight - height) / 2)}px`,
      width: `${width}px`,
      height: `${height}px`,
    })
    // the pixels of the size, on the box: the logical size stays the CSS size, as the pointer expects
    app.renderer.resize(width, height, shape.width / width)
  }
  return {
    /** The shape that the view has, none when it is not recorded. */
    get shape() {
      return shape
    },
    frameMs,
    /**
     * Frames by hand: `begin` takes the ticker off the browser, `frame` makes the next one (the frame `n` is at `n` frames of the
     * video), `end` gives the ticker back. Needs a shape, for its rate.
     */
    steps: {
      begin() {
        stepped = { n: 0 }
        app.ticker.lastTime = -frameMs()
      },
      /** `warm` is a frame that is not counted: it only lets what is built come to rest. */
      frame(warm = false) {
        if (!stepped) throw new Error('no render is on')
        const time = stepped.n * frameMs()
        app.ticker.lastTime = time - frameMs()
        update(time)
        if (!warm) stepped.n++
      },
      end() {
        stepped = undefined
        due = 0
      },
    },
    /** Gives the view the shape of a picture, or none. */
    set: (next: Shape | undefined) => {
      if (!next && !shape) return
      if (!shape) addEventListener('resize', fit)
      shape = next
      panel.pin(!!next)
      // a picture that is recorded is drawn at its rate: the gate of the drawing sees to it
      if (!next) removeEventListener('resize', fit)
      fit()
    },
    destroy: () => removeEventListener('resize', fit),
  }
}
