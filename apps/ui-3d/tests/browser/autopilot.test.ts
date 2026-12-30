import type { NodeLive } from '@wada-wada/graph'
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { createView } from '../../src/index.ts'
import { AUTOPILOT } from '../../src/config.ts'
import { chain, frames, idle, mount, pinView, pointer } from './view-helpers.ts'

pinView()

const resume = AUTOPILOT.resume
beforeEach(() => {
  AUTOPILOT.resume = 600
})
afterEach(() => {
  AUTOPILOT.resume = resume
})

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const heard = (peak: number): NodeLive => ({
  created: 1,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  signal: { peak, value: 0 },
})

/** A view of a patch that plays, with the autopilot asked for. */
async function filmed(over: { playing?: boolean; autopilot?: boolean } = {}) {
  const { playing = true, autopilot = true } = over
  const element = mount()
  const view = await createView(element, { onselect: vi.fn() })
  const canvas = element.querySelector('canvas')!
  const show = (more: object = {}) =>
    view.update({ ...idle, graph: chain(8), playing, autopilot, ...more })
  view.live(Object.fromEntries(['n0', 'n1', 'n2', 'n3'].map((id) => [id, heard(1)])))
  show()
  await frames(3)
  const at = view.locate('n3')!
  const moved = () => {
    const now = view.locate('n3')
    return now ? Math.hypot(now.x - at.x, now.y - at.y) : Infinity
  }
  return { element, view, canvas, at, moved, show }
}

test('with the autopilot asked for it films while it plays, and not before', async () => {
  const { view, moved, show } = await filmed({ playing: false })
  await wait(1000)
  expect(view.autopiloting()).toBe(false)
  expect(moved()).toBeLessThan(1)
  show({ playing: true })
  // a move starts gently: it has gone a little in the first second or two
  await wait(6000)
  expect(view.autopiloting()).toBe(true)
  expect(moved()).toBeGreaterThan(5)
  view.destroy()
})

test('it does not film when it is not asked for', async () => {
  const { view, moved } = await filmed({ autopilot: false })
  await wait(1000)
  expect(view.autopiloting()).toBe(false)
  expect(moved()).toBeLessThan(1)
  view.destroy()
})

test('when the play stops the camera comes back to where it was', async () => {
  const { view, moved, show } = await filmed()
  await wait(6000)
  expect(moved()).toBeGreaterThan(5)
  show({ playing: false })
  await frames(3)
  expect(view.autopiloting()).toBe(false)
  await wait(AUTOPILOT.back * 2 + 400)
  expect(moved()).toBeLessThan(2)
  view.destroy()
})

test('asking for it no more ends it the same way', async () => {
  const { view, moved, show } = await filmed()
  await wait(2000)
  show({ autopilot: false })
  await frames(3)
  expect(view.autopiloting()).toBe(false)
  await wait(AUTOPILOT.back * 2 + 400)
  expect(moved()).toBeLessThan(2)
  view.destroy()
})

test('a click is no steering: the camera goes home, and the autopilot goes on after a few seconds', async () => {
  const { view, canvas, moved } = await filmed()
  await wait(6000)
  expect(moved()).toBeGreaterThan(5)
  // time to come home before it goes on
  AUTOPILOT.resume = AUTOPILOT.back * 2 + 800
  pointer(canvas, 'pointerdown', { x: 30, y: 560 })
  pointer(canvas, 'pointerup', { x: 30, y: 560 })
  expect(view.autopiloting()).toBe(false)
  await wait(AUTOPILOT.back * 2 + 400)
  expect(moved()).toBeLessThan(2)
  await wait(1000)
  expect(view.autopiloting()).toBe(true)
  view.destroy()
})

test('a drag of the camera takes it over where it is, and the autopilot goes on after a few seconds', async () => {
  const { view, canvas, moved } = await filmed()
  await wait(6000)
  AUTOPILOT.resume = AUTOPILOT.back * 2
  pointer(canvas, 'pointerdown', { x: 30, y: 560 })
  for (let i = 1; i <= 4; i++) pointer(canvas, 'pointermove', { x: 30 + i * 20, y: 560 })
  pointer(canvas, 'pointerup', { x: 110, y: 560 })
  await frames(3)
  expect(view.autopiloting()).toBe(false)
  const there = moved()
  // it is not sent back: the camera is the user's
  await wait(AUTOPILOT.back)
  expect(Math.abs(moved() - there)).toBeLessThan(2)
  await wait(AUTOPILOT.resume)
  expect(view.autopiloting()).toBe(true)
  view.destroy()
})

test('a wheel takes it over too, and the autopilot waits while the user goes on', async () => {
  const { view, canvas } = await filmed()
  await wait(500)
  const wheel = () =>
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -30, bubbles: true, cancelable: true }))
  wheel()
  expect(view.autopiloting()).toBe(false)
  // the user keeps at it: it does not start in between
  for (let i = 0; i < 5; i++) {
    await wait(AUTOPILOT.resume / 2)
    wheel()
    expect(view.autopiloting()).toBe(false)
  }
  await wait(AUTOPILOT.resume + 600)
  expect(view.autopiloting()).toBe(true)
  view.destroy()
})

test('another view puts the camera back where the autopilot found it, in both views', async () => {
  const { view, moved, show } = await filmed()
  await wait(6000)
  expect(moved()).toBeGreaterThan(5)
  show({ technical: true, autopilot: false })
  await frames(3)
  expect(view.autopiloting()).toBe(false)
  show({ technical: false, autopilot: false })
  await frames(3)
  expect(moved()).toBeLessThan(2)
  view.destroy()
})

test('a new document ends it, with the camera back too', async () => {
  const { view, moved, show } = await filmed()
  await wait(6000)
  show({ document: 1, autopilot: false })
  await frames(3)
  expect(view.autopiloting()).toBe(false)
  expect(moved()).toBeLessThan(2)
  view.destroy()
})

test('without the autopilot an editor over the view changes nothing of the camera', async () => {
  const { view, moved, show } = await filmed({ autopilot: false })
  show({ inset: 400 })
  await wait(800)
  expect(moved()).toBeLessThan(1)
  show({ inset: 0 })
  await wait(300)
  expect(moved()).toBeLessThan(1)
  view.destroy()
})

test('an editor that opens over the view moves what the autopilot shows into the part that is left, smoothly', async () => {
  const { view, show } = await filmed()
  await wait(6000)
  const at = () => view.locate('n3')?.x ?? Infinity
  // how far the picture goes between two frames of the autopilot alone
  let before = at()
  let usual = 0
  for (let i = 0; i < 30; i++) {
    await frames(1)
    usual = Math.max(usual, Math.abs(at() - before))
    before = at()
  }
  show({ inset: 400 })
  let most = 0
  for (let i = 0; i < 90; i++) {
    await frames(1)
    most = Math.max(most, Math.abs(at() - before))
    before = at()
  }
  // no jump: nothing goes further in a frame than the autopilot goes, and some pixels on that
  expect(most).toBeLessThan(usual + 12)
  view.destroy()
})
