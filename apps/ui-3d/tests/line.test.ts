import { expect, test } from 'vite-plus/test'
import { LINK, RING } from '../src/config.ts'
import {
  dashed,
  heightAlong,
  linkPieces,
  pieceStarts,
  ribbonOf,
  ringDashes,
  type Vec3,
} from '../src/line.ts'

const straight: Vec3[] = [
  [0, 0, 0],
  [1, 0, 0],
  [3, 0, 0],
]

test('dashes start and end a path, evenly, each with as many points', () => {
  const found = dashed(straight, 0.4, 0.2, 3)
  expect(found).toHaveLength(5)
  expect(found.every((piece) => piece.length === 3)).toBe(true)
  expect(found[0]![0]).toEqual([0, 0, 0])
  expect(found.at(-1)!.at(-1)![0]).toBeCloseTo(3)
  const lengths = found.map((piece) => piece.at(-1)![0] - piece[0]![0])
  for (const length of lengths) expect(length).toBeCloseTo(lengths[0]!)
  // with a gap between two
  expect(found[1]![0]![0]).toBeGreaterThan(found[0]!.at(-1)![0])
})

test('a path shorter than a dash is one dash', () => {
  expect(
    dashed(
      [
        [0, 0, 0],
        [0.1, 0, 0],
      ],
      0.4,
      0.2,
      2,
    ),
  ).toEqual([
    [
      [0, 0, 0],
      [0.1, 0, 0],
    ],
  ])
})

test('audio is full, modulation dashed and events dotted', () => {
  expect(linkPieces(straight, 'audio')).toEqual([straight])
  const dashes = linkPieces(straight, 'modulation')
  const dots = linkPieces(straight, 'event')
  expect(dashes.length).toBeGreaterThan(1)
  expect(dots.length).toBeGreaterThan(dashes.length)
})

test('a ribbon is as wide as asked, and faces the camera', () => {
  const bent: Vec3[] = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 1],
  ]
  for (const back of [
    [0, 0, 1],
    [1, 0, 0],
    [0, -1, 0],
  ] as Vec3[]) {
    const { positions, normals, indices } = ribbonOf([bent], LINK.width, back)
    expect(positions).toHaveLength(3 * 2 * 3)
    expect(indices).toHaveLength(2 * 6)
    const at = (i: number): Vec3 => [
      positions[3 * i]!,
      positions[3 * i + 1]!,
      positions[3 * i + 2]!,
    ]
    for (let i = 0; i < 3; i++)
      expect(Math.hypot(...at(2 * i).map((v, k) => v - at(2 * i + 1)[k]!))).toBeCloseTo(LINK.width)
    expect(Array.from(normals.slice(0, 3), (v) => v + 0)).toEqual(back.map((v) => v + 0))
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [at(indices[i]!), at(indices[i + 1]!), at(indices[i + 2]!)]
      const u = b.map((v, k) => v - a[k]!)
      const v = c.map((value, k) => value - a[k]!)
      const face =
        (u[1]! * v[2]! - u[2]! * v[1]!) * back[0] +
        (u[2]! * v[0]! - u[0]! * v[2]!) * back[1] +
        (u[0]! * v[1]! - u[1]! * v[0]!) * back[2]
      // never from behind
      expect(face).toBeGreaterThanOrEqual(-1e-9)
    }
  }
})

test('the dashes of a ring lie on a circle or a pill, and move along it', () => {
  for (const half of [0, 2]) {
    const still = ringDashes(half, 1, 0)
    for (let i = 0; i < still.length; i += 3) {
      const [x, y, z] = [still[i]!, still[i + 1]!, still[i + 2]!]
      expect(Math.hypot(Math.max(0, Math.abs(x) - half), y)).toBeCloseTo(1, 2)
      expect(z).toBe(0)
    }
    const moved = ringDashes(half, 1, 0.5)
    expect(moved).toHaveLength(still.length)
    expect(moved).not.toEqual(still)
    // nearly a period on, each dash is where the next one was
    const stride = RING.points * 2 * 3
    for (const [i, v] of ringDashes(half, 1, 0.99999).entries())
      expect(v).toBeCloseTo(still[(i + stride) % still.length]!, 3)
  }
})

test('the pieces of a dashed link map as one line, and the ribbon has its distance along it', () => {
  const straight: Vec3[] = [
    [0, 0, 0],
    [10, 0, 0],
  ]
  expect(pieceStarts(straight, 'audio')).toEqual([0])
  const pieces = linkPieces(straight, 'modulation')
  const starts = pieceStarts(straight, 'modulation')
  expect(starts).toHaveLength(pieces.length)
  const { uvs } = ribbonOf(pieces, LINK.width, [0, 0, 1], starts)
  let vertex = 0
  for (const [d, piece] of pieces.entries()) {
    // each piece starts at its own start and runs on by its own length
    expect(uvs[vertex * 2]).toBeCloseTo(starts[d]!)
    const last = vertex + (piece.length - 1) * 2
    expect(uvs[last * 2]! - uvs[vertex * 2]!).toBeCloseTo(piece.at(-1)![0]! - piece[0]![0]!)
    // across: 1 on one edge and 0 on the other
    expect([uvs[vertex * 2 + 1], uvs[vertex * 2 + 3]]).toEqual([1, 0])
    vertex += piece.length * 2
  }
})

test('the height of a path rises between its ends, level at both and never past them', () => {
  const line = Array.from({ length: 41 }, (_, i): Vec3 => [i / 20, 0, 0])
  const zs = heightAlong(line, 0, 3).map((p) => p[2])
  expect(zs[0]).toBe(0)
  expect(zs.at(-1)).toBeCloseTo(3)
  for (let i = 1; i < zs.length; i++) expect(zs[i]!).toBeGreaterThanOrEqual(zs[i - 1]!)
  const middle = zs[21]! - zs[20]!
  expect(zs[1]! - zs[0]!).toBeLessThan(middle / 10)
  expect(zs.at(-1)! - zs.at(-2)!).toBeLessThan(middle / 10)
  // the plan is not touched
  expect(heightAlong(line, 0, 3).map(([x, y]) => [x, y])).toEqual(line.map(([x, y]) => [x, y]))
})

test('a path between ports at one height stays at it', () => {
  const bent: Vec3[] = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
  ]
  expect(heightAlong(bent, 3, 3).map((p) => p[2])).toEqual([3, 3, 3])
})
