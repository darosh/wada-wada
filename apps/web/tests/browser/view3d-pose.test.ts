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
type Camera = { pose(): Pose | undefined; putAt(pose: Pose): void }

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
})
