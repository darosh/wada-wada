import { expect, test } from 'vite-plus/test'
import { corners, fit, island, lit } from '../../src/island.ts'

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

test('it is scaled to fit and centred in the square', () => {
  const cells = island(3)
  const { radius, x, y } = fit(cells, 136)
  const points = cells.flatMap((c) => corners(c, radius).map(([px, py]) => [px + x, py + y]))
  const [xs, ys] = [points.map((p) => p[0]!), points.map((p) => p[1]!)]
  expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(136)
  expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(136)
  expect(
    Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
  ).toBeCloseTo(136)
})

test('known progress lights the first cells that grew, and unknown progress makes waves', () => {
  const cells = island(5)
  const on = (done: number) => cells.map((_, i) => lit(cells, i, 0, done)).filter(Boolean).length
  expect([on(0), on(1)]).toEqual([0, cells.length])
  expect(on(0.5)).toBe(Math.round(cells.length / 2))
  const seen = new Set(Array.from({ length: 40 }, (_, t) => lit(cells, 0, t / 10)))
  expect(seen.size).toBe(2)
})
