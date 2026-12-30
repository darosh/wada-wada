import { describe, expect, it } from 'vite-plus/test'
import { damp, Gimbal } from '../src/gimbal.ts'

describe('damp', () => {
  it('is the same for the same time, in frames of any length', () => {
    let a = { value: 0, speed: 0 }
    for (let i = 0; i < 30; i++) a = damp(a.value, a.speed, 10, 0.2, 1 / 60)
    let b = { value: 0, speed: 0 }
    for (let i = 0; i < 15; i++) b = damp(b.value, b.speed, 10, 0.2, 1 / 30)
    expect(a.value).toBeCloseTo(b.value, 9)
    expect(a.speed).toBeCloseTo(b.speed, 9)
  })

  it('does not overshoot from rest, and ends at the goal', () => {
    let s = { value: 0, speed: 0 }
    for (let i = 0; i < 600; i++) {
      s = damp(s.value, s.speed, 10, 0.2, 1 / 60)
      expect(s.value).toBeLessThanOrEqual(10)
    }
    expect(s.value).toBeCloseTo(10, 6)
  })

  it('starts gently: the speed builds up from rest, and is not at its peak at once', () => {
    const one = damp(0, 0, 10, 0.2, 1 / 60)
    const two = damp(one.value, one.speed, 10, 0.2, 1 / 60)
    expect(one.speed).toBeGreaterThan(0)
    expect(two.speed).toBeGreaterThan(one.speed)
    // the peak is the goal times 2/smooth, over e: 10 * 10 / e
    expect(one.speed).toBeLessThan(0.8 * ((10 * 10) / Math.E))
  })
})

describe('Gimbal', () => {
  it('has no goal until it is aimed, and the camera is left alone', () => {
    const g = new Gimbal(() => 200)
    const at = { x: 1, y: 2, reach: 50 }
    g.tick(16, at)
    expect(at).toEqual({ x: 1, y: 2, reach: 50 })
    expect(g.moving).toBe(false)
  })

  it('follows the goal, ends exactly on it, and then is done', () => {
    const g = new Gimbal(() => 200)
    const at = { x: 0, y: 0, reach: 50 }
    const goal = g.aim(at)
    goal.x = 5
    goal.reach = 25
    g.tick(16, at)
    expect(at.x).toBeGreaterThan(0)
    expect(at.x).toBeLessThan(1)
    for (let i = 0; i < 300 && g.moving; i++) g.tick(16, at)
    expect(g.moving).toBe(false)
    expect(at).toEqual({ x: 5, y: 0, reach: 25 })
  })

  it('takes more of the goal on, while it moves', () => {
    const g = new Gimbal(() => 200)
    const at = { x: 0, y: 0, reach: 50 }
    g.aim(at).x = 2
    for (let i = 0; i < 5; i++) g.tick(16, at)
    expect(g.aim(at).x).toBe(2)
    g.aim(at).x = 4
    for (let i = 0; i < 300 && g.moving; i++) g.tick(16, at)
    expect(at.x).toBe(4)
  })

  it('lets go, when something else takes the camera', () => {
    const g = new Gimbal(() => 200)
    const at = { x: 0, y: 0, reach: 50 }
    g.aim(at).x = 9
    g.tick(16, at)
    g.drop()
    const x = at.x
    g.tick(16, at)
    expect(at.x).toBe(x)
  })
})

describe('Glide that follows', () => {
  it('goes to its target as a gimbal: gently, with no overshoot, and ends on it', async () => {
    const { Glide } = await import('../src/ease.ts')
    const g = new Glide(0)
    g.follow(60, 450)
    expect(g.target).toBe(60)
    g.tick(16)
    expect(g.value).toBeGreaterThan(0)
    expect(g.value).toBeLessThan(1)
    let peak = 0
    for (let i = 0; i < 400 && g.moving; i++) {
      g.tick(16)
      peak = Math.max(peak, g.value)
    }
    expect(g.moving).toBe(false)
    expect(g.value).toBe(60)
    expect(peak).toBe(60)
  })

  it('a new target on the way goes on from the speed that it has, and a timed one takes over', async () => {
    const { Glide } = await import('../src/ease.ts')
    const g = new Glide(0)
    g.follow(60, 450)
    for (let i = 0; i < 10; i++) g.tick(16)
    const at = g.value
    g.follow(0, 450)
    g.tick(16)
    // it was going up: it does not turn on the spot
    expect(g.value).toBeGreaterThan(at)
    g.to(10, { ms: 100, ease: 'linear' })
    for (let i = 0; i < 10; i++) g.tick(16)
    expect(g.value).toBe(10)
  })
})
