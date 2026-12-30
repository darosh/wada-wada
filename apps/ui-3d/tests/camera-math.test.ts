import { describe, expect, it } from 'vite-plus/test'
import {
  dollyFor,
  groundHit,
  grabShift,
  lensFor,
  lookedAtFor,
  zoomAt,
  type Rig,
} from '../src/camera-math.ts'

const rig = (tilt: number, yaw = 0): Rig => ({ x: 3, y: -2, z: 6, reach: 20, tilt, yaw, fov: 24 })
const aspect = 4 / 3
const slope = (fov: number) => Math.tan((fov * Math.PI) / 360)

describe('groundHit', () => {
  it.each([
    [0, 0],
    [60, 0],
    [80, 0],
    [0, 30],
    [70, 30],
  ])('at the centre is the target (tilt %i, yaw %i)', (tilt, yaw) => {
    const hit = groundHit(rig(tilt, yaw), { x: 0, y: 0 }, aspect)!
    expect(hit.x).toBeCloseTo(3, 6)
    expect(hit.y).toBeCloseTo(-2, 6)
  })

  it('above the horizon is undefined', () => {
    expect(groundHit(rig(89), { x: 0, y: 0.9 }, aspect)).toBeUndefined()
  })
})

describe('grabShift', () => {
  it('puts the grabbed point under the pointer', () => {
    const from = { x: 0.3, y: -0.2 }
    const to = { x: -0.1, y: 0.4 }
    const before = rig(70, 20)
    const point = groundHit(before, from, aspect)!
    const shift = grabShift(before, from, to, aspect)!
    const after = { ...before, x: before.x + shift.x, y: before.y + shift.y }
    const now = groundHit(after, to, aspect)!
    expect(now.x).toBeCloseTo(point.x, 6)
    expect(now.y).toBeCloseTo(point.y, 6)
  })

  it('is one to one from above', () => {
    const slope = Math.tan((24 * Math.PI) / 360)
    const shift = grabShift(rig(0), { x: 0, y: 0 }, { x: 0.5, y: 0 }, aspect)!
    expect(shift.x).toBeCloseTo(-0.5 * 20 * slope * aspect, 6)
    expect(shift.y).toBeCloseTo(0, 6)
  })

  it('is undefined when a point is above the horizon', () => {
    expect(grabShift(rig(89), { x: 0, y: 0.9 }, { x: 0, y: 0 }, aspect)).toBeUndefined()
  })
})

describe('zoomAt', () => {
  const limits = { min: 2, max: 100 }
  it.each([2, 0.5])('keeps the point under the pointer (factor %f)', (factor) => {
    const before = rig(70, 20)
    const ndc = { x: 0.4, y: -0.3 }
    const point = groundHit(before, ndc, aspect)!
    const next = zoomAt(before, ndc, factor, aspect, limits)
    expect(next.reach).toBeCloseTo(20 / factor, 6)
    const now = groundHit({ ...before, ...next }, ndc, aspect)!
    expect(now.x).toBeCloseTo(point.x, 6)
    expect(now.y).toBeCloseTo(point.y, 6)
  })

  it('clamps reach and still holds the point', () => {
    const before = rig(60)
    const ndc = { x: -0.5, y: 0.2 }
    const point = groundHit(before, ndc, aspect)!
    const next = zoomAt(before, ndc, 100, aspect, limits)
    expect(next.reach).toBe(2)
    const now = groundHit({ ...before, ...next }, ndc, aspect)!
    expect(now.x).toBeCloseTo(point.x, 6)
  })

  it('leaves the target when the pointer has no hit', () => {
    const next = zoomAt(rig(89), { x: 0, y: 0.9 }, 2, aspect, limits)
    expect(next).toEqual({ x: 3, y: -2, reach: 10 })
  })
})

const lens = (tilt: number) => lensFor(tilt, { flat: 1, full: 24, until: 60, curve: 'inOutCubic' })

describe('lensFor', () => {
  it('is the flat lens from above, the full one at the end of the range, and between in a line', () => {
    expect(lensFor(0, { flat: 1, full: 24, until: 60 })).toBe(1)
    expect(lensFor(30, { flat: 1, full: 24, until: 60 })).toBeCloseTo(12.5, 9)
    expect(lensFor(60, { flat: 1, full: 24, until: 60 })).toBe(24)
    expect(lensFor(85, { flat: 1, full: 24, until: 60 })).toBe(24)
  })
  it('goes along a curve that is level at its ends: no corner at the full lens', () => {
    expect(lens(0)).toBe(1)
    expect(lens(60)).toBe(24)
    expect(lens(30)).toBeCloseTo(12.5, 9)
    // the slope at the ends, a degree in: far less than that of a line (0.38 a degree)
    expect(lens(1) - lens(0)).toBeLessThan(0.01)
    expect(lens(60) - lens(59)).toBeLessThan(0.01)
  })
  it('keeps what the camera looks at the same size: distance goes with the lens', () => {
    // what is in sight at the target: distance times slope
    expect(dollyFor(24, 24)).toBe(1)
    expect(dollyFor(1, 24) * slope(1)).toBeCloseTo(slope(24), 9)
  })
})

describe('lookedAtFor', () => {
  it('is the same point for no shift', () => {
    expect(lookedAtFor({ x: 3, y: -2 }, 30, 20, 0, 600, 24)).toEqual({ x: 3, y: -2 })
  })

  it.each([
    [0, 0],
    [60, 0],
    [70, 35],
    [30, 90],
  ])(
    'puts the point that far to the right of the middle of the screen (tilt %i, yaw %i)',
    (tilt, yaw) => {
      const want = { x: 3, y: -2 }
      const at = lookedAtFor(want, yaw, 20, 150, 600, 24)
      const shifted: Rig = { ...rig(tilt, yaw), x: at.x, y: at.y }
      // 150 pixels of a screen 800 wide is a quarter of half of it
      const hit = groundHit(shifted, { x: (2 * 150) / 800, y: 0 }, 800 / 600)!
      expect(hit.x).toBeCloseTo(want.x, 6)
      expect(hit.y).toBeCloseTo(want.y, 6)
    },
  )

  it('goes to the left for a shift to the left', () => {
    const a = lookedAtFor({ x: 0, y: 0 }, 0, 20, 100, 600, 24)
    const b = lookedAtFor({ x: 0, y: 0 }, 0, 20, -100, 600, 24)
    expect(a.x).toBeLessThan(0)
    expect(b.x).toBeCloseTo(-a.x, 9)
  })
})
