import { expect, test } from 'vite-plus/test'
import { boxLoop, dashed, loopsOf, rounded, smoothed, type Point } from '../src/tech/group.ts'

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })
const long = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
const length = (loop: readonly Point[]) =>
  loop.map((p, i) => long(p, loop[(i + 1) % loop.length]!)).reduce((x, y) => x + y, 0)

test('one box has one loop of four corners, round it by the padding', () => {
  const loops = loopsOf([box(0, 0, 10, 4)], 1.5)
  expect(loops).toHaveLength(1)
  expect(loops[0]).toHaveLength(4)
  expect(length(loops[0]!)).toBe(2 * (13 + 7))
})

test('boxes that the padding joins have one loop, as long as the shape that they make', () => {
  // 3 apart: padded by 1.5 each they touch
  const loops = loopsOf([box(0, 0, 10, 4), box(13, 0, 10, 4)], 1.5)
  expect(loops).toHaveLength(1)
  expect(loops[0]).toHaveLength(4)
  expect(length(loops[0]!)).toBe(2 * (26 + 7))
})

test('boxes that are far apart have a loop each, and a box above and aside makes an L', () => {
  expect(loopsOf([box(0, 0, 10, 4), box(40, 0, 10, 4)], 1.5)).toHaveLength(2)
  const [l] = loopsOf([box(0, 0, 20, 4), box(0, 7, 8, 4)], 1.5)
  expect(l).toHaveLength(6)
})

test('a ring of boxes has a hole, which is a loop too', () => {
  const ring = [
    box(0, 0, 10, 4),
    box(13, 0, 10, 4),
    box(0, 14, 10, 4),
    box(13, 14, 10, 4),
    box(0, 7, 3, 4),
    box(20, 7, 3, 4),
  ]
  expect(loopsOf(ring, 1.5).length).toBeGreaterThanOrEqual(2)
})

test('nothing has no loops', () => {
  expect(loopsOf([], 1.5)).toEqual([])
})

test('round corners are shorter than square ones, and inner corners stay', () => {
  const square = boxLoop(box(0, 0, 10, 4), 0.5)
  const round = rounded(square, 0.5)
  expect(length(round)).toBeLessThan(length(square))
  expect(length(round)).toBeCloseTo(2 * (11 + 5) - 4 * 0.5 * (2 - Math.PI / 2), 1)
  const [l] = loopsOf([box(0, 0, 20, 4), box(0, 7, 8, 4)], 1.5)
  // an L has 5 corners that turn outwards and one that turns in: the last stays one point
  expect(rounded(l!, 1.5, 4).length).toBe(5 * 5 + 1)
})

test('dashes are as long as asked, with the gaps between, round the whole loop', () => {
  const lines = dashed(boxLoop(box(0, 0, 10, 4), 0), 1, 0.5)
  const total = lines.map(([a, b]) => long(a, b)).reduce((x, y) => x + y, 0)
  expect(total).toBeCloseTo((28 / 1.5) * 1, 0)
  for (const [a, b] of lines)
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(1 + 1e-9)
})

test('dashing ends, whatever the lengths: the phase may fall a hair short of the end of a dash', () => {
  for (const width of [3.3, 7.1, 10.7, 0.1 + 0.2, 13.37]) {
    const lines = dashed(boxLoop(box(0, 0, width, width / 3), 1.5), 0.8, 0.5)
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.length).toBeLessThan(1000)
  }
})

const area = (rects: readonly { width: number; height: number }[]) =>
  rects.map((r) => r.width * r.height).reduce((a, b) => a + b, 0)

test('a hole with no other node in it is filled, one with a node stays', () => {
  const ring = [
    box(0, 0, 10, 4),
    box(13, 0, 10, 4),
    box(0, 14, 10, 4),
    box(13, 14, 10, 4),
    box(0, 7, 3, 4),
    box(20, 7, 3, 4),
  ]
  // the hole: x 4.5..18.5, y 5.5..12.5 grown; make it clear of the padding
  const wide = [box(0, 0, 30, 4), box(0, 20, 30, 4), box(0, 5, 4, 14), box(26, 5, 4, 14)]
  const empty = smoothed(wide, 1.5, 0, [])
  expect(loopsOf(empty, 0)).toHaveLength(1)
  const kept = smoothed(wide, 1.5, 0, [box(10, 10, 5, 3)])
  expect(loopsOf(kept, 0)).toHaveLength(2)
  expect(ring.length).toBe(6)
})

test('a dent narrower than the limit is filled, a wider one stays, and a foreign node is not swallowed', () => {
  // two boxes 9 apart (7.5 → 3 left once padded): a notch of 3 rows
  const pair = [box(0, 0, 10, 4), box(10, 10, 10, 4)]
  const plain = smoothed(pair, 1.5, 0, [])
  const closed = smoothed(pair, 1.5, 5, [])
  expect(area(closed)).toBeGreaterThan(area(plain))
  expect(area(smoothed(pair, 1.5, 0.5, []))).toBeLessThanOrEqual(area(closed))
  const far = [box(0, 0, 10, 4), box(40, 0, 10, 4)]
  expect(loopsOf(smoothed(far, 1.5, 5, []), 0)).toHaveLength(2)
  const guard = box(10, 5, 10, 4)
  const around = smoothed(pair, 1.5, 5, [guard])
  const inGuard = around.some(
    (r) => r.x < 15 && r.x + r.width > 15 && r.y < 7 && r.y + r.height > 7,
  )
  expect(inGuard).toBe(false)
})

test('what closing adds keeps the padding away from another box, and does not hug it', () => {
  // two boxes with another between them, 4 rows apart vertically: closing fills the gap round it
  const pair = [box(0, 0, 10, 4), box(0, 14, 10, 4)]
  const other = box(0, 7, 10, 4)
  const rects = smoothed(pair, 1.5, 5, [other])
  const hugging = rects.some(
    (r) =>
      r.y < other.y - 1.5 &&
      r.y + r.height > other.y - 1.5 &&
      r.x < 10 &&
      r.x + r.width > 0 &&
      r.y + r.height > other.y - 1.49,
  )
  expect(
    rects.every(
      (r) =>
        r.y + r.height <= other.y - 1.5 + 1e-9 ||
        r.y >= other.y + other.height + 1.5 - 1e-9 ||
        r.y + r.height <= 5.5 + 1e-9 ||
        r.y >= 12.5 - 1e-9,
    ),
  ).toBe(true)
  expect(hugging).toBe(false)
})

test('inner corners are round when asked: an L has them all round, and a longer line for the same loop', () => {
  const [l] = loopsOf([box(0, 0, 20, 4), box(0, 7, 8, 4)], 1.5)
  const outer = rounded(l!, 1.5, 4)
  const both = rounded(l!, 1.5, 4, 1.5)
  expect(both.length).toBe(6 * 5)
  expect(length(both)).toBeLessThan(length(outer))
})

test('dashes move with the phase', () => {
  const loop = boxLoop(box(0, 0, 10, 4), 0)
  const [a, b] = [dashed(loop, 0.5, 0.5, 0), dashed(loop, 0.5, 0.5, 0.25)]
  expect(a[0]![1]).not.toEqual(b[0]![1])
})

test('a padding of a quarter row is the same on every side', () => {
  const [one] = smoothed([box(0, 0, 10, 4)], 1.25, 5, [])
  expect(one).toMatchObject({ x: -1.25, y: -1.25, width: 12.5, height: 6.5 })
})

test('a box far off to the left, or anywhere else, does not block what closing fills', () => {
  const pair = [box(0, 0, 10, 4), box(13, 0, 10, 4)]
  const [x, y] = [-60, -2]
  for (const away of [box(x, y, 12, 5), box(80, y, 12, 5), box(0, 60, 12, 5), box(0, -60, 12, 5)])
    expect(loopsOf(smoothed(pair, 1.25, 5, [away]), 0)).toHaveLength(1)
})
