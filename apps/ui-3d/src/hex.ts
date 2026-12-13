// The honeycomb on the xy plane: cells in axial coordinates, y up. The corners point up
// and down, so that neighbours in a row touch.
import { GRID } from './config.ts'

export interface Hex {
  q: number
  r: number
}

/** A corner of a cell, from its middle: `i` counts from the one just above the right side. */
export const corner = (i: number, size: number): [number, number] => {
  const angle = (i * Math.PI) / 3 + Math.PI / 6
  return [size * Math.cos(angle), size * Math.sin(angle)]
}

export const toWorld = ({ q, r }: Hex) => ({
  x: GRID.cell * Math.sqrt(3) * (q + r / 2),
  y: GRID.cell * 1.5 * r,
})

/** Steps from one cell to another. */
export const distance = (a: Hex, b: Hex) => {
  const q = a.q - b.q
  const r = a.r - b.r
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2
}

const directions = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const

/** The cells `k` steps around a centre. */
export function ring(center: Hex, k: number): Hex[] {
  if (!k) return [center]
  let q = center.q + directions[4][0] * k
  let r = center.r + directions[4][1] * k
  const cells: Hex[] = []
  for (const [dq, dr] of directions)
    for (let i = 0; i < k; i++) {
      cells.push({ q, r })
      q += dq
      r += dr
    }
  return cells
}

export const cellKey = ({ q, r }: Hex) => `${q},${r}`

/** The cell that a point is in. */
export function fromWorld(x: number, y: number): Hex {
  const r = y / (1.5 * GRID.cell)
  const q = x / (Math.sqrt(3) * GRID.cell) - r / 2
  // round all three coordinates, and take the one that was off most from the other two
  let [a, b, c] = [Math.round(q), Math.round(r), Math.round(-q - r)]
  const [da, db, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(c + q + r)]
  if (da > db && da > dc) a = -b - c
  else if (db > dc) b = -a - c
  // no negative zero
  return { q: a + 0, r: b + 0 }
}
