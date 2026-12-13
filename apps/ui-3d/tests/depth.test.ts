import { expect, test } from 'vite-plus/test'
import { BALL, NODE } from '../src/config.ts'
import { nearFor } from '../src/depth.ts'

/** The smallest difference of depth that a 24-bit buffer can tell at distance `z`. */
const step = (z: number, near: number) => (z * z) / (near * 2 ** 24)

test('layers can be told apart however far the camera is', () => {
  for (const z of [2, 8, 30, 60, 200]) {
    expect(NODE.layer).toBeGreaterThan(8 * step(z, nearFor(z - 1)))
    expect(NODE.above).toBeGreaterThan(8 * step(z, nearFor(z - 1)))
  }
})

test('the near plane stays in front of what is closest', () => {
  expect(nearFor(1.4)).toBeLessThan(1.4 - BALL.radius)
  expect(nearFor(0)).toBe(0.1)
  // no nodes yet
  expect(nearFor(Infinity)).toBe(0.1)
})
