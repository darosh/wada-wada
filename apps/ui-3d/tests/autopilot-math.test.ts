import { describe, expect, it } from 'vite-plus/test'
import {
  pickWeighted,
  seeded,
  splineAt,
  stepSpring,
  turnTo,
  type Spring,
} from '../src/autopilot-math.ts'

describe('stepSpring', () => {
  it('converges to the target', () => {
    const s: Spring = { value: 0, speed: 0 }
    for (let i = 0; i < 500; i++) stepSpring(s, 10, 3, 10)
    expect(Math.abs(s.value - 10)).toBeLessThan(1e-3)
  })

  it.each([1, 500])('never passes the target from rest (steps of %i ms)', (ms) => {
    const s: Spring = { value: 0, speed: 0 }
    for (let t = 0; t < 8000; t += ms) {
      stepSpring(s, 10, 3, ms)
      expect(s.value).toBeLessThanOrEqual(10 + 1e-9)
    }
  })

  it('gives the same for one long step as for many short ones', () => {
    const a: Spring = { value: 2, speed: 5 }
    const b: Spring = { value: 2, speed: 5 }
    stepSpring(a, -4, 2, 1000)
    for (let i = 0; i < 1000; i++) stepSpring(b, -4, 2, 1)
    expect(a.value).toBeCloseTo(b.value, 4)
    expect(a.speed).toBeCloseTo(b.speed, 4)
  })
})

describe('turnTo', () => {
  it('goes the short way round', () => {
    expect(turnTo(350, 10)).toBe(370)
    expect(turnTo(10, 350)).toBe(-10)
    expect(turnTo(0, 180)).toBe(180)
  })
})

describe('seeded', () => {
  it('repeats for a seed, and differs between seeds', () => {
    const [a, b, c] = [seeded(1), seeded(1), seeded(2)]
    const [x, y, z] = [a(), b(), c()]
    expect(x).toBe(y)
    expect(x).not.toBe(z)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThan(1)
  })
})

const same = (item: number) => item

describe('pickWeighted', () => {
  it('never takes a zero weight', () => {
    expect(pickWeighted([0, 1, 0], same, () => 0)).toBe(1)
    expect(pickWeighted([0, 1, 0], same, () => 0.99)).toBe(1)
  })
  it('is undefined when nothing has weight', () => {
    expect(pickWeighted([0, 0], same, () => 0.5)).toBeUndefined()
    expect(pickWeighted([], same, () => 0.5)).toBeUndefined()
  })
  it('follows the weights', () => {
    const random = seeded(7)
    const count = [0, 0]
    for (let i = 0; i < 3000; i++) count[pickWeighted([0, 1], (n) => (n ? 3 : 1), random)!]!++
    expect(count[1]! / count[0]!).toBeGreaterThan(2.7)
    expect(count[1]! / count[0]!).toBeLessThan(3.3)
  })
})

describe('splineAt', () => {
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 4, y: 2, z: 1 },
    { x: 8, y: -2, z: 3 },
  ]
  it.each([
    [0, 0],
    [0.5, 1],
    [1, 2],
  ])('passes through its points (u %f)', (u, i) => {
    const at = splineAt(points, u)
    expect(at.x).toBeCloseTo(points[i]!.x, 9)
    expect(at.y).toBeCloseTo(points[i]!.y, 9)
    expect(at.z).toBeCloseTo(points[i]!.z, 9)
  })
  it('is the point itself for one point', () => {
    expect(splineAt([points[1]!], 0.3)).toEqual(points[1])
  })
})
