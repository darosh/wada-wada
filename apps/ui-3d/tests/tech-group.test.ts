import { expect, test } from 'vite-plus/test'
import { outlineOf, type Segment } from '../src/tech/group.ts'

const length = (segments: Segment[]) =>
  segments.reduce((sum, [x1, y1, x2, y2]) => sum + Math.abs(x2 - x1) + Math.abs(y2 - y1), 0)

test('one box has an outline of four sides, round it by the padding', () => {
  const segments = outlineOf([{ x: 0, y: 0, width: 10, height: 4 }], 2)
  expect(segments).toHaveLength(4)
  expect(length(segments)).toBe(2 * (14 + 8))
})

test('boxes that the padding joins have one outline, as long as the shape that they make', () => {
  // two boxes in a row, 3 apart: padded by 2 each they overlap
  const joined = outlineOf(
    [
      { x: 0, y: 0, width: 10, height: 4 },
      { x: 13, y: 0, width: 10, height: 4 },
    ],
    2,
  )
  expect(joined).toHaveLength(4)
  expect(length(joined)).toBe(2 * (27 + 8))
})

test('boxes that are far apart have an outline each', () => {
  const apart = outlineOf(
    [
      { x: 0, y: 0, width: 10, height: 4 },
      { x: 40, y: 0, width: 10, height: 4 },
    ],
    2,
  )
  expect(apart).toHaveLength(8)
})

test('a box above and to the side makes an L, with six sides', () => {
  const l = outlineOf(
    [
      { x: 0, y: 0, width: 20, height: 4 },
      { x: 0, y: 7, width: 8, height: 4 },
    ],
    2,
  )
  expect(l).toHaveLength(6)
})

test('nothing has no outline', () => {
  expect(outlineOf([], 2)).toEqual([])
})
