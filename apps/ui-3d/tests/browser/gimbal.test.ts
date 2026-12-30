// The hand at the camera is followed by a gimbal: the camera goes to where the hand asked, gently.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { createView } from '../../src/index.ts'
import { CAMERA } from '../../src/config.ts'
import { chain, frames, idle, mount, pinView, pointer } from './view-helpers.ts'

pinView()

beforeEach(() => {
  CAMERA.gimbal = 450
})
afterEach(() => {
  CAMERA.gimbal = 0
})

const drag = (canvas: HTMLCanvasElement) => {
  pointer(canvas, 'pointerdown', { x: 100, y: 300 })
  for (let i = 1; i <= 8; i++) pointer(canvas, 'pointermove', { x: 100 + i * 20, y: 300 })
  pointer(canvas, 'pointerup', { x: 260, y: 300 })
}

/** Where the end of a chain is before, just after and long after a drag, with this gimbal. */
const where = async (gimbal: number) => {
  CAMERA.gimbal = gimbal
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  // it is for the recording
  view.setShape({ width: 800, height: 450 })
  view.update({ ...idle, graph: chain(6) })
  await frames(3)
  const before = view.locate('out')!
  drag(element.querySelector('canvas')!)
  const early = view.locate('out')!
  // the gimbal is done in well under a second
  await new Promise((done) => setTimeout(done, 1800))
  const settled = view.locate('out')!
  view.destroy()
  return { before, early, settled }
}

test('a drag goes to the same place with the gimbal as without, but not at once', async () => {
  const free = await where(0)
  const held = await where(450)
  expect(held.settled.x).toBeCloseTo(free.settled.x, 0)
  expect(held.settled.y).toBeCloseTo(free.settled.y, 0)
  // it moved, and the camera was still on its way when the drag ended
  expect(Math.abs(held.settled.x - held.before.x)).toBeGreaterThan(20)
  expect(Math.abs(held.early.x - held.before.x)).toBeLessThan(
    Math.abs(held.settled.x - held.before.x) * 0.95,
  )
})
