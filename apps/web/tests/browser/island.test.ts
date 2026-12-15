import { expect, test } from 'vite-plus/test'
import { corners, island, layout, lit } from '../../src/island.ts'

test('an island has 12 to 21 cells that touch, for any seed', () => {
  for (let seed = 1; seed < 60; seed++) {
    const cells = island(seed)
    expect(cells.length).toBeGreaterThanOrEqual(12)
    expect(cells.length).toBeLessThanOrEqual(21)
    expect(new Set(cells.map((c) => `${c.q},${c.r}`)).size).toBe(cells.length)
    // each one is next to an earlier one
    for (const [i, c] of [...cells.entries()].slice(1))
      expect(
        cells
          .slice(0, i)
          .some(
            (o) => Math.max(...[c.q - o.q, c.r - o.r, o.q - c.q + o.r - c.r].map(Math.abs)) === 1,
          ),
      ).toBe(true)
  }
  expect(island(7)).toEqual(island(7))
})

test('cells keep their size, and the area holds all of them', () => {
  for (const seed of [3, 4, 5]) {
    const cells = island(seed)
    const { width, height, x, y } = layout(cells, 14, 2)
    const points = cells.flatMap((c) => corners(c, 14).map(([px, py]) => [px + x, py + y]))
    expect(Math.min(...points.map((p) => p[0]!))).toBeCloseTo(2)
    expect(Math.min(...points.map((p) => p[1]!))).toBeCloseTo(2)
    expect(Math.max(...points.map((p) => p[0]!))).toBeCloseTo(width - 2)
    expect(Math.max(...points.map((p) => p[1]!))).toBeCloseTo(height - 2)
  }
})

test('known progress lights the first cells that grew, and unknown progress makes waves', () => {
  const cells = island(5)
  const on = (done: number) => cells.map((_, i) => lit(cells, i, 0, done)).filter(Boolean).length
  expect([on(0), on(1)]).toEqual([0, cells.length])
  expect(on(0.5)).toBe(Math.round(cells.length / 2))
  const seen = new Set(Array.from({ length: 40 }, (_, t) => lit(cells, 0, t / 10)))
  expect(seen.size).toBe(2)
})
