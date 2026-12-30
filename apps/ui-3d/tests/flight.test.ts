import { describe, expect, it } from 'vite-plus/test'
import { Flight } from '../src/flight.ts'
import type { Rates } from '../src/move.ts'
import type { Pose } from '../src/shots.ts'

const start: Pose = { x: 0, y: 0, z: 0, reach: 100, tilt: 0, yaw: 0 }
const rest: Rates = { x: 0, y: 0, z: 0, reach: 0, tilt: 0, yaw: 0 }
const stops = [
  { pose: { x: 10, y: 0, z: 0, reach: 50, tilt: 0, yaw: 0 }, ms: 2000 },
  { pose: { x: 10, y: 8, z: 0, reach: 50, tilt: 60, yaw: 20 }, ms: 3000 },
  { pose: { x: -5, y: 8, z: 0, reach: 20, tilt: 60, yaw: 20 }, ms: 2500 },
]
const path = new Flight(start, rest, rest, stops)
/** Per second, from a step of a millisecond. */
const speed = (f: Flight, ms: number, k: keyof Pose) => ((f.at(ms + 1)[k] - f.at(ms)[k]) / 1) * 1000

describe('Flight', () => {
  it('is at each pose at the time of its stop, and at rest at the end', () => {
    expect(path.ms).toBe(7500)
    const first = path.at(2000)
    expect(first.x).toBeCloseTo(10, 6)
    expect(first.reach).toBeCloseTo(50, 6)
    const second = path.at(5000)
    expect(second.tilt).toBeCloseTo(60, 6)
    expect(second.yaw).toBeCloseTo(20, 6)
    expect(path.at(7500).x).toBeCloseTo(-5, 6)
    expect(path.at(9000).reach).toBeCloseTo(20, 6)
    expect(speed(path, 7498, 'x')).toBeCloseTo(0, 1)
  })

  it('does not stop on the way: the speed through a pose is not zero, and does not jump', () => {
    // x goes on past the first pose, where it was going to 10 and then stays
    expect(Math.abs(speed(path, 5000, 'tilt'))).toBeLessThan(40)
    expect(Math.abs(speed(path, 2000, 'y'))).toBeGreaterThan(0.5)
    for (const t of [1999, 2000, 2001, 4999, 5000, 5001]) {
      const [a, b] = [speed(path, t - 1, 'y'), speed(path, t, 'y')]
      expect(Math.abs(b - a)).toBeLessThan(0.05)
    }
  })

  it('starts at the speed that it is given: it joins what came before', () => {
    const going = { ...rest, x: 3, tilt: 5 }
    const f = new Flight(start, going, rest, stops)
    expect(speed(f, 0, 'x')).toBeCloseTo(3, 1)
    expect(speed(f, 0, 'tilt')).toBeCloseTo(5, 1)
  })

  it('turns the short way round, pose after pose', () => {
    const f = new Flight({ ...start, yaw: 170 }, rest, rest, [
      { pose: { ...start, yaw: -170 }, ms: 1000 },
      { pose: { ...start, yaw: 170 }, ms: 1000 },
    ])
    expect(f.at(1000).yaw).toBeCloseTo(190, 6)
    expect(f.at(2000).yaw).toBeCloseTo(170, 6)
  })

  it('does not go back and forth at a pose where the path turns round', () => {
    const f = new Flight(start, rest, rest, [
      { pose: { ...start, x: 10 }, ms: 1000 },
      { pose: { ...start, x: 0 }, ms: 1000 },
    ])
    for (let t = 0; t <= 2000; t += 20) expect(f.at(t).x).toBeLessThanOrEqual(10 + 1e-6)
    expect(speed(f, 1000, 'x')).toBeCloseTo(0, 1)
  })

  it('gives the speed and push that it has, to carry on from', () => {
    const { speed: v } = path.rates(1000)
    expect(v.x).toBeCloseTo(speed(path, 1000, 'x'), 1)
    expect(v.reach).toBeCloseTo(speed(path, 1000, 'reach'), 0)
  })
})
