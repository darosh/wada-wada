import { expect, test } from 'vite-plus/test'
import { motion } from '../src/frame-graph.ts'

const still = { x: 0, y: 0, z: 0, reach: 10, tilt: 0, yaw: 0 }

test('a camera that stays has no motion, and no time is none', () => {
  expect(motion(still, still, 33)).toBe(0)
  expect(motion(still, { ...still, x: 5 }, 0)).toBe(0)
})

test('a move is in reaches a second: half a reach in half a second is one', () => {
  expect(motion(still, { ...still, x: 5 }, 500)).toBeCloseTo(1, 5)
})

test('a zoom and a turn count, by their share and by radians', () => {
  expect(motion(still, { ...still, reach: 20 }, 1000)).toBeCloseTo(Math.LN2, 5)
  expect(motion(still, { ...still, yaw: 90 }, 1000)).toBeCloseTo(Math.PI / 2, 5)
})
