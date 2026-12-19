// The honeycomb in axial coordinates, as the view has it: `r` grows upwards, a cell is
// `sqrt(3)` wide and rows are `1.5` apart. Lines are made of the sides they cross.

export interface Cell {
  q: number
  r: number
}

const SPAN = 1 << 10
const MID = SPAN >> 1

/** A number for a cell, for sets and maps. Coordinates stay within ±512. */
export const keyOf = (q: number, r: number) => (q + MID) * SPAN + (r + MID)

/** A number for the side that two neighbouring keys share. */
export const sideOf = (a: number, b: number) => (a < b ? a * SPAN * SPAN + b : b * SPAN * SPAN + a)

export const DIRECTIONS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const

const SQRT3 = Math.sqrt(3)

export const worldX = (q: number, r: number) => SQRT3 * (q + r / 2)
export const worldY = (r: number) => 1.5 * r

/** Steps from one cell to another. */
export const distance = (aq: number, ar: number, bq: number, br: number) => {
  const q = aq - bq
  const r = ar - br
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2
}

/** The cells exactly `k` steps from a centre. */
export function ring(q: number, r: number, k: number): Cell[] {
  if (!k) return [{ q, r }]
  const cells: Cell[] = []
  let cq = q + DIRECTIONS[4][0] * k
  let cr = r + DIRECTIONS[4][1] * k
  for (const [dq, dr] of DIRECTIONS)
    for (let i = 0; i < k; i++) {
      cells.push({ q: cq, r: cr })
      cq += dq
      cr += dr
    }
  return cells
}

/** The cells of a straight line, ends included. Every two next to each other share a side. */
export function line(aq: number, ar: number, bq: number, br: number): Cell[] {
  const n = distance(aq, ar, bq, br)
  const cells: Cell[] = []
  // a nudge, so that a line along a side always goes the same way
  const [eq, er] = [1e-6, 2e-6]
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0
    const fq = aq + (bq - aq) * t + eq
    const fr = ar + (br - ar) * t + er
    const fs = -fq - fr
    let rq = Math.round(fq)
    let rr = Math.round(fr)
    const rs = Math.round(fs)
    const [dq, dr, ds] = [Math.abs(rq - fq), Math.abs(rr - fr), Math.abs(rs - fs)]
    if (dq > dr && dq > ds) rq = -rr - rs
    else if (dr > ds) rr = -rq - rs
    cells.push({ q: rq + 0, r: rr + 0 })
  }
  return cells
}

/** The cell of a key. */
export const cellOf = (key: number): Cell => ({
  q: Math.floor(key / SPAN) - MID,
  r: (key % SPAN) - MID,
})
