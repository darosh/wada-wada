// The view in a render: its frames are made by hand, one frame of the video each, and are the same every time.
import type { NodeLive } from '@wada-wada/graph'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createView, type View } from '../../src/index.ts'
import { chain, frames, idle, mount, pinView } from './view-helpers.ts'

pinView()

const views: View[] = []
afterEach(() => {
  for (const view of views.splice(0)) view.destroy()
})

const SHAPE = { width: 270, height: 480 }
const heard = (peak: number): NodeLive => ({
  created: 1,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  signal: { peak, value: 0 },
})

/** A view of a patch that plays, ready to be rendered. */
async function made() {
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  views.push(view)
  // the autopilot is asked for once the render has begun: before, the live view would start it at a time of its own
  const show = (autopilot: boolean) =>
    view.update({ ...idle, graph: chain(8), playing: true, autopilot })
  show(false)
  view.live(Object.fromEntries(['n0', 'n1', 'n2', 'n3'].map((id) => [id, heard(1)])))
  await frames(3)
  return { element, view, show }
}

/** A short text of what the canvas shows. */
function hash(canvas: HTMLCanvasElement) {
  const text = canvas.toDataURL('image/png')
  let sum = 0
  for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) >>> 0
  return `${text.length}:${sum}`
}

async function rendered(over: { autopilot?: boolean; count: number; fly?: boolean }) {
  const { view, show, element } = await made()
  await view.beginRender(SHAPE, 30)
  if (over.autopilot) show(true)
  if (over.fly) view.flyTo({ x: 2, y: 1, z: 0, reach: 9, tilt: 0.4, yaw: 0.3 }, 2000)
  let last: HTMLCanvasElement | undefined
  for (let n = 0; n < over.count; n++) last = view.renderFrame()
  return { view, element, canvas: last!, pose: view.pose() }
}

test('beginRender gives the canvas the pixels of the shape, and a frame is that canvas', async () => {
  const { canvas } = await rendered({ count: 1 })
  expect(canvas.width).toBe(SHAPE.width)
  expect(canvas.height).toBe(SHAPE.height)
})

test('two renders of one state draw the same frames', async () => {
  const one = await rendered({ count: 12 })
  const a = hash(one.canvas)
  one.view.endRender()
  const two = await rendered({ count: 12 })
  expect(hash(two.canvas)).toBe(a)
})

test('a flight of 2000 ms ends on its pose after 60 frames at 30 fps, and not before', async () => {
  const early = await rendered({ count: 50, fly: true })
  expect(Math.abs(early.pose!.reach - 9)).toBeGreaterThan(0.01)
  early.view.endRender()
  const done = await rendered({ count: 62, fly: true })
  expect(done.pose!.reach).toBeCloseTo(9, 1)
  expect(done.pose!.yaw).toBeCloseTo(0.3, 2)
})

test('the autopilot makes the same moves in two renders', async () => {
  const one = await rendered({ autopilot: true, count: 120 })
  const a = one.pose
  one.view.endRender()
  const two = await rendered({ autopilot: true, count: 120 })
  expect(two.pose).toEqual(a)
})

test('endRender gives the live view back', async () => {
  const { view, element } = await rendered({ count: 3 })
  view.endRender()
  let drawn = 0
  const stop = view.afterDraw(() => drawn++)
  await frames(5)
  stop()
  expect(drawn).toBeGreaterThan(0)
  expect(element.style.width).toBe('')
})
