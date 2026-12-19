import { expect, test } from 'vite-plus/test'
import { distance, line, ring, sideOf, keyOf } from '../src/hex.ts'

test('a line has a cell for each step, and neighbours all the way', () => {
  for (const [bq, br] of [
    [5, 0],
    [0, 4],
    [-3, 3],
    [4, -2],
    [3, 3],
  ] as const) {
    const cells = line(0, 0, bq, br)
    expect(cells).toHaveLength(distance(0, 0, bq, br) + 1)
    for (let i = 1; i < cells.length; i++)
      expect(distance(cells[i - 1]!.q, cells[i - 1]!.r, cells[i]!.q, cells[i]!.r)).toBe(1)
    expect(cells.at(-1)).toEqual({ q: bq, r: br })
  }
})

test('a ring has six cells for each step of its radius', () => {
  expect(ring(0, 0, 3)).toHaveLength(18)
  expect(ring(2, -1, 0)).toEqual([{ q: 2, r: -1 }])
})

test('a side is the same from both cells', () => {
  expect(sideOf(keyOf(0, 0), keyOf(1, 0))).toBe(sideOf(keyOf(1, 0), keyOf(0, 0)))
})
