// The shape of the loader: a few hexagons grown from the middle, like an island.

export interface Cell {
  q: number
  r: number
  /** Steps from the first cell. */
  ring: number
}

const around = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const

/** A number from 0 to 1, always the same for a seed. */
export function random(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const key = (q: number, r: number) => `${q},${r}`

/**
 * 12 to 21 cells, each next to one before it, in the order that they grew. Some of the
 * cells beside the island are skipped for good, which leaves bays.
 */
export function island(seed: number): Cell[] {
  const next = random(seed)
  const count = 12 + Math.floor(next() * 10)
  const cells: Cell[] = [{ q: 0, r: 0, ring: 0 }]
  const taken = new Set([key(0, 0)])
  const skipped = new Set<string>()
  let guard = 0
  while (cells.length < count && guard++ < 1000) {
    const from = cells[Math.floor(next() * cells.length)]!
    const [dq, dr] = around[Math.floor(next() * 6)]!
    const [q, r] = [from.q + dq, from.r + dr]
    if (taken.has(key(q, r)) || skipped.has(key(q, r))) continue
    // about a quarter of the places that are tried stay empty
    if (next() < 0.25) {
      skipped.add(key(q, r))
      continue
    }
    taken.add(key(q, r))
    cells.push({ q, r, ring: from.ring + 1 })
  }
  return cells
}

/** The corners of a cell, pointing up, as `x,y` pairs for a circle of this radius. */
export function corners(cell: Cell, radius: number) {
  const x = radius * Math.sqrt(3) * (cell.q + cell.r / 2)
  const y = radius * 1.5 * cell.r
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30)
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)] as const
  })
}

/** The radius of a cell, and where the middle of the island goes, for it to fill a square. */
export function fit(cells: Cell[], size: number) {
  const unit = cells.flatMap((cell) => corners(cell, 1))
  const [xs, ys] = [unit.map((p) => p[0]), unit.map((p) => p[1])]
  const [width, height] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
  const radius = size / Math.max(width, height)
  return {
    radius,
    x: size / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * radius,
    y: size / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * radius,
  }
}

/**
 * Whether a cell is lit. With a known `done` (0 to 1) the first cells that grew are lit;
 * without one waves go out from the middle at `time` seconds.
 */
export function lit(cells: Cell[], index: number, time: number, done?: number) {
  if (done !== undefined) return index < Math.round(done * cells.length)
  return Math.sin(2 * time - cells[index]!.ring * 0.9) > 0.35
}
