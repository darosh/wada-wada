// The camera of the 3D view can be read and put back, for the shots of a scenario.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { loadExample } from './menu.ts'

interface Pose {
  x: number
  y: number
  z: number
  reach: number
  tilt: number
  yaw: number
}
type Camera = {
  pose(): Pose | undefined
  putAt(pose: Pose): void
  flyTo(pose: Pose, ms: number): void
}

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const view = () => (one('[data-view="3d"]') as HTMLElement & { view: Camera }).view

describe('the pose of the camera', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  }, 40_000)

  test('is read, put elsewhere and put back', async () => {
    await loadExample('test/play-tone')
    await vi.waitFor(() => expect(view().pose()).toBeDefined(), 10_000)
    const first = view().pose()!
    for (const n of Object.values(first)) expect(Number.isFinite(n)).toBe(true)

    view().putAt({ ...first, tilt: 45, yaw: 30, reach: first.reach * 0.8 })
    const moved = view().pose()!
    expect(moved.tilt).toBeCloseTo(45)
    expect(moved.yaw).toBeCloseTo(30)
    expect(moved.reach).toBeCloseTo(first.reach * 0.8)

    view().putAt(first)
    expect(view().pose()).toEqual(first)
  })

  test('flies to a pose in the time that is asked, and is there at rest', async () => {
    const first = view().pose()!
    const there = { ...first, tilt: 50, yaw: 25, reach: first.reach * 0.7 }
    view().flyTo(there, 800)
    // on the way: not yet there, and not where it was
    await vi.waitFor(() => expect(view().pose()!.yaw).toBeGreaterThan(first.yaw + 0.5), 3000)
    expect(view().pose()!.yaw).toBeLessThan(25)
    await vi.waitFor(() => expect(view().pose()!.yaw).toBeCloseTo(25, 3), 5000)
    const end = view().pose()!
    expect(end.tilt).toBeCloseTo(50, 3)
    expect(end.reach).toBeCloseTo(there.reach, 3)
    // at rest: it stays
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(view().pose()!.yaw).toBeCloseTo(25, 3)
    view().putAt(first)
  })

  test('flights one after the other are one path: it is at each pose in its time, and a cut ends it', async () => {
    const first = view().pose()!
    const one = { ...first, tilt: 40, yaw: 20 }
    const two = { ...first, tilt: 40, yaw: -20, reach: first.reach * 0.8 }
    view().flyTo(one, 600)
    view().flyTo(two, 600)
    await vi.waitFor(() => expect(view().pose()!.yaw).toBeCloseTo(-20, 3), 5000)
    expect(view().pose()!.reach).toBeCloseTo(two.reach, 3)
    // a flight, and then a cut: the camera is where it was put, and stays
    view().flyTo({ ...first, yaw: 60 }, 5000)
    view().putAt(first)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(view().pose()).toEqual(first)
  })
})
