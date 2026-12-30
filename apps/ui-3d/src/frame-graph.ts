// The frames of a recorded picture, drawn in it: how long each took to draw and how long it came
// after the one before, for the last couple of seconds, and what goes on in the scene. For a take
// that stutters: where it does, and what there was to see then. It is drawn after the frame, so a
// frame shows what came before it.

import { Container, Graphics, Text } from 'pixi.js'
import type { Frame } from './frame-watch.ts'
import type { Pose } from './shots.ts'

/** How many frames the graph holds, and the size of a frame in it (pixels), and its height. */
const FRAMES = 150
const STEP = 2
const HEIGHT = 100
/** The time at the top of the graph, in ms: two frames of 30 a second, and some. */
const TOP = 70
const MARGIN = 12
/** The height of the graph of the camera's motion, and what its top is: screens a second. */
const MOVE_HEIGHT = 60
const MOVE_TOP = 1.5
/** Where a time is in the graph of the frames, from its top. */
const y = (ms: number) => HEIGHT - Math.min(1, ms / TOP) * HEIGHT
/** The height of the whole graph. */
const PLATE = 68 + HEIGHT + 22 + MOVE_HEIGHT + 6

/**
 * How fast the picture moves for the camera, in screens a second: the move of the target in
 * reaches, the zoom as a share of the reach, and the turns in radians, taken together.
 */
export function motion(from: Pose, to: Pose, ms: number): number {
  if (ms <= 0) return 0
  const move = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / Math.max(1e-6, to.reach)
  const zoom = Math.abs(Math.log(Math.max(1e-6, to.reach) / Math.max(1e-6, from.reach)))
  const turn = (Math.hypot(to.tilt - from.tilt, to.yaw - from.yaw) * Math.PI) / 180
  return ((move + zoom + turn) * 1000) / ms
}

export interface FrameGraph {
  root: Container
  show(on: boolean): void
  /** The graph is at the bottom left of a view this high. */
  layout(height: number): void
  destroy(): void
}

/** `scene` says what goes on, in a short line. */
export function createFrameGraph(
  frames: (call: (frame: Frame) => void) => () => void,
  scene: () => string,
  /** What one frame of the recording takes, in ms. */
  frameMs: () => number,
  pose: () => Pose | undefined = () => undefined,
): FrameGraph {
  const root = new Container()
  root.visible = false
  root.position.set(MARGIN, MARGIN)
  const plate = new Graphics()
  const bars = new Graphics()
  const text = new Text({
    text: '',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0xffffff, lineHeight: 15 },
  })
  text.position.set(6, 4)
  bars.position.set(6, 68)
  root.addChild(plate, bars, text)
  const width = FRAMES * STEP + 12
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- pixi's fill, not an array's
  plate.rect(0, 0, width, PLATE).fill({ color: 0x000000, alpha: 0.65 })

  const history: { gap: number; work: number; speed: number; change: number }[] = []
  let last: { pose: Pose; scene: number; speed: number } | undefined
  let count = 0
  let began = 0

  const tick = ({ at, gap, work, scene: now }: Frame) => {
    if (!root.visible) return
    // the motion of the camera since the frame before, in the time of the scene, and how much
    // that changed: a jump in it is a jerk
    const at3 = pose()
    const speed = at3 && last ? motion(last.pose, at3, now - last.scene) : 0
    const change = last ? Math.abs(speed - last.speed) : 0
    last = at3 && { pose: at3, scene: now, speed }
    history.push({ gap, work, speed, change })
    if (history.length > FRAMES) history.shift()
    began ||= at
    count++
    bars.clear()
    for (const [i, f] of history.entries()) {
      const color = f.gap > frameMs() * 1.5 ? 0xff4444 : f.work > frameMs() ? 0xffaa33 : 0x44cc77
      bars.rect(i * STEP, y(f.work), STEP - 1, HEIGHT - y(f.work)).fill(color)
      bars.rect(i * STEP, y(f.gap) - 1, STEP - 1, 2).fill(0xffffff)
      // below: the speed of the camera, and the change of it from the frame before (a jerk)
      const top = HEIGHT + 22
      const [s, c] = [Math.min(1, f.speed / MOVE_TOP), Math.min(1, f.change / (MOVE_TOP / 4))]
      bars.rect(i * STEP, top + MOVE_HEIGHT * (1 - s), STEP - 1, MOVE_HEIGHT * s).fill(0x5599ff)
      bars.rect(i * STEP, top + MOVE_HEIGHT * (1 - c), STEP - 1, MOVE_HEIGHT * c).fill(0xff55cc)
    }
    // the frame of the recording, and the frame before it
    bars
      .moveTo(0, y(frameMs()))
      .lineTo(FRAMES * STEP, y(frameMs()))
      .stroke({ width: 1, color: 0x88aaff, alpha: 0.8 })
    // every frame, or the number of the frame would skip: the text costs more than the graph
    text.text =
      `frame ${count}  t ${((at - began) / 1000).toFixed(2)} s\n` +
      `gap ${gap.toFixed(1)} ms  work ${work.toFixed(1)} ms\n` +
      `camera ${speed.toFixed(2)} screens/s  jerk ${change.toFixed(2)}\n` +
      scene()
  }
  const stop = frames(tick)

  return {
    root,
    layout(height) {
      root.position.y = height - PLATE - MARGIN
    },
    show(on) {
      if (on === root.visible) return
      root.visible = on
      history.length = 0
      count = 0
      began = 0
      last = undefined
    },
    destroy() {
      stop()
      root.destroy({ children: true })
    },
  }
}
