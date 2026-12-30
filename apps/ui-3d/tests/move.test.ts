import { describe, expect, it } from 'vite-plus/test'
import { AUTOPILOT } from '../src/config.ts'
import { Move, moveMs, type Rates } from '../src/move.ts'
import type { Pose } from '../src/shots.ts'

const from: Pose = { x: 0, y: 0, z: 0, reach: 10, tilt: 10, yaw: 0 }
const to: Pose = { x: 6, y: -3, z: 0, reach: 14, tilt: 40, yaw: 30 }
const rest: Rates = { x: 0, y: 0, z: 0, reach: 0, tilt: 0, yaw: 0 }
const moving: Rates = { x: 1, y: -0.5, z: 0, reach: 0.4, tilt: 3, yaw: -2 }
const pushing: Rates = { x: 0.2, y: 0.1, z: 0, reach: -0.1, tilt: 1, yaw: 0.5 }
/** Per second, from a step of a millisecond. */
const speedOf = (m: Move, ms: number, key: keyof Rates, step = 1) =>
  ((m.at(ms + step)[key] - m.at(ms)[key]) / step) * 1000

describe('Move', () => {
  it('starts where it is and ends at rest at the pose, and stays there', () => {
    const m = new Move(from, to, rest, rest, 3000)
    const start = m.at(0)
    for (const k of ['x', 'y', 'z', 'reach', 'tilt', 'yaw'] as const)
      expect(start[k]).toBeCloseTo(from[k], 9)
    expect(m.at(3000)).toEqual(to)
    expect(m.at(5000)).toEqual(to)
    expect(speedOf(m, 2998, 'x')).toBeCloseTo(0, 1)
    expect(speedOf(m, 2998, 'tilt')).toBeCloseTo(0, 1)
  })

  it('takes up the speed and the push of the camera: it does not jump from a move before', () => {
    const m = new Move(from, to, moving, pushing, 4000)
    for (const key of ['x', 'y', 'reach', 'tilt', 'yaw'] as const) {
      expect(speedOf(m, 0, key, 0.01)).toBeCloseTo(moving[key], 2)
      const accel = (speedOf(m, 0.02, key, 0.01) - speedOf(m, 0, key, 0.01)) / 0.00002
      expect(accel).toBeCloseTo(pushing[key], 1)
    }
  })

  it('is the same pose for the same time, whatever times were asked before', () => {
    const a = new Move(from, to, moving, pushing, 4000)
    const b = new Move(from, to, moving, pushing, 4000)
    for (let t = 0; t < 4000; t += 37) a.at(t)
    expect(b.at(1234)).toEqual(a.at(1234))
  })

  it('turns the short way round', () => {
    const m = new Move({ ...from, yaw: 170 }, { ...to, yaw: -170 }, rest, rest, 2000)
    expect(m.at(2000).yaw).toBeCloseTo(190, 9)
    expect(Math.abs(m.at(1000).yaw - 180)).toBeLessThan(1)
  })

  it('does not go past the pose for a move from rest', () => {
    const m = new Move(from, to, rest, rest, 3000)
    for (let t = 0; t <= 3000; t += 50) expect(m.at(t).x).toBeLessThanOrEqual(to.x + 1e-9)
  })
})

describe('moveMs', () => {
  it('is longer for a farther pose, not faster, and no shorter than the least', () => {
    const near = moveMs(from, { ...from, x: 0.1 })
    const far = moveMs(from, { ...from, x: 100 })
    expect(near).toBe(AUTOPILOT.move.shortest)
    expect(far).toBeGreaterThan(near * 5)
  })

  it('keeps the fastest moment of the move to the speed of the config', () => {
    const goal = { ...from, x: 30, reach: 20 }
    const ms = moveMs(from, goal)
    const m = new Move(from, goal, rest, rest, ms)
    let fastest = 0
    for (let t = 0; t < ms; t += 10) {
      const over = Math.hypot(
        speedOf(m, t, 'x') / 15 / AUTOPILOT.move.pace.where,
        speedOf(m, t, 'reach') / m.at(t).reach / AUTOPILOT.move.pace.zoom,
      )
      fastest = Math.max(fastest, over)
    }
    expect(fastest).toBeLessThan(1.05)
  })

  it('can be asked to take longer', () => {
    expect(moveMs(from, { ...from, x: 0.1 }, 6000)).toBe(6000)
  })
})
