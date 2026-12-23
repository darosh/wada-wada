import { expect, test } from 'vite-plus/test'
import {
  dashesOf,
  discData,
  extrudeData,
  lineData,
  outlinePoints,
  puckData,
  rectData,
  quadData,
  type Mesh,
  type Point,
} from '../src/solid.ts'

const vertex = (data: Float32Array, i: number) =>
  [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!] as const

/** The normal of each triangle, as long as twice its area, and its middle. */
const triangles = ({ positions, indices }: Mesh) =>
  Array.from({ length: indices.length / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => vertex(positions, indices[i * 3 + k]!))
    const u = [b![0] - a![0], b![1] - a![1], b![2] - a![2]] as const
    const v = [c![0] - a![0], c![1] - a![1], c![2] - a![2]] as const
    return {
      normal: [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ] as const,
      middle: [(a![0] + b![0] + c![0]) / 3, (a![1] + b![1] + c![1]) / 3] as const,
    }
  })

/** Twice the area of triangles that face the front. */
const front = (mesh: Mesh) => {
  let sum = 0
  for (const { normal } of triangles(mesh)) {
    expect(normal[2]).toBeGreaterThanOrEqual(0)
    sum += normal[2]
  }
  return sum
}

test('a puck has a front, and sides that face out, and no back', () => {
  const { cap, rim } = puckData(0, 1, 0.4, 0.1, 32)
  // a strip across, with no point in the middle
  expect(cap.indices).toHaveLength(30 * 3)
  expect(front(cap)).toBeCloseTo(32 * 0.9 * 0.9 * Math.sin((2 * Math.PI) / 32))
  expect([...cap.positions].filter((_, i) => i % 3 === 2)).toEqual(
    Array.from({ length: 32 }, () => expect.closeTo(0.2)),
  )
  // the side and the bevel, two triangles for each step
  expect(rim.indices).toHaveLength(2 * 32 * 6)
  for (const { normal, middle } of triangles(rim)) {
    expect(normal[0] * middle[0] + normal[1] * middle[1]).toBeGreaterThan(0)
    expect(normal[2]).toBeGreaterThanOrEqual(-1e-9)
  }
  for (let i = 0; i < rim.normals.length; i += 3)
    expect(Math.hypot(...vertex(rim.normals, i / 3))).toBeCloseTo(1)
})

test('a wide puck is a pill, as long as asked', () => {
  const { cap, rim } = puckData(2, 1, 0.4, 0, 32)
  const xs = [...rim.positions].filter((_, i) => i % 3 === 0)
  const ys = [...rim.positions].filter((_, i) => i % 3 === 1)
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(-3), expect.closeTo(3)])
  expect([Math.min(...ys), Math.max(...ys)]).toEqual([expect.closeTo(-1), expect.closeTo(1)])
  // the rectangle in the middle and the two half circles
  expect(front(cap) / 2).toBeGreaterThan(8 + 3)
  expect(front(cap) / 2).toBeLessThan(8 + Math.PI)
})

test('a line keeps its width at the tip of a spike', () => {
  const mesh = lineData(
    [
      [0, 0],
      [0.5, 0],
      [0.5001, 1],
      [0.5002, 0],
      [1, 0],
    ],
    0.1,
  )
  expect([...mesh.positions].every(Number.isFinite)).toBe(true)
})

test('a line is finite when points are one, as of an arc at its start or spare points', () => {
  const same = lineData(
    [
      [1, 1],
      [1, 1],
      [1, 1],
    ],
    0.5,
  )
  expect([...same.positions].every(Number.isFinite)).toBe(true)
  // points repeated at the end do not turn the last piece
  const spare = lineData(
    [
      [0, 0],
      [1, 0],
      [1, 0],
      [1, 0],
    ],
    0.2,
  )
  expect(front(spare) / 2).toBeCloseTo(0.2)
})

test('a quad is a rectangle along an angle', () => {
  const mesh = quadData(1, 2, 4, 1, Math.PI / 2)
  expect(front(mesh) / 2).toBeCloseTo(4)
  const xs = [...mesh.positions].filter((_, i) => i % 3 === 0)
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(0.5), expect.closeTo(1.5)])
})

test('discs and rectangles face the front', () => {
  expect(front(discData(1, 1, 2, 16)) / 2).toBeCloseTo(8 * 4 * Math.sin(Math.PI / 8))
  expect(front(rectData(-1, -2, 3, 4)) / 2).toBeCloseTo(12)
})

test('the outline of a pill is closed, and goes around it', () => {
  const points = outlinePoints(1, 1, 32)
  expect(points.at(-1)).toEqual(points[0])
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(-2), expect.closeTo(2)])
  expect([Math.min(...ys), Math.max(...ys)]).toEqual([expect.closeTo(-1), expect.closeTo(1)])
  // none cuts into it
  for (const [x, y] of points)
    expect(Math.hypot(Math.max(0, Math.abs(x) - 1), y)).toBeGreaterThan(0.999)
})

const square: Point[] = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
]

/** Each triangle faces the way its first vertex says. */
const facing = ({ positions, normals, indices }: Mesh & { normals: Float32Array }) =>
  triangles({ positions, indices }).map(({ normal, middle }, i) => {
    const said = vertex(normals, indices[i * 3]!)
    expect(normal[0] * said[0] + normal[1] * said[1] + normal[2] * said[2]).toBeGreaterThan(0)
    return { middle, said }
  })

const area = (mesh: Mesh) =>
  triangles(mesh).reduce((sum, { normal }) => sum + Math.max(0, normal[2]) / 2, 0)

test('an outline is extruded with a front, a back and sides that face out', () => {
  const mesh = extrudeData(square, 0.5)
  for (const { middle, said } of facing(mesh))
    if (!said[2]) expect(said[0] * middle[0] + said[1] * middle[1]).toBeGreaterThan(0)
  expect(area(mesh)).toBeCloseTo(4)
  expect(new Set([...mesh.positions].filter((_, i) => i % 3 === 2))).toEqual(new Set([0.25, -0.25]))
})

test('with a hole the front is smaller, and there are sides inside that face in', () => {
  const mesh = extrudeData(square, 0.5, 0.5)
  expect(area(mesh)).toBeCloseTo(4 - 1)
  const inner = facing(mesh).filter(
    ({ middle, said }) => !said[2] && Math.max(...middle.map(Math.abs)) < 0.9,
  )
  expect(inner).toHaveLength(8)
  for (const { middle, said } of inner)
    expect(said[0] * middle[0] + said[1] * middle[1]).toBeLessThan(0)
})

test('a triangle is extruded as one', () => {
  const arrow: Point[] = [
    [1, 0],
    [-1, 0.8],
    [-1, -0.8],
  ]
  const mesh = extrudeData(arrow, 0.5)
  facing(mesh)
  expect(area(mesh)).toBeCloseTo(1.6)
  // a front, a back, and two for each side
  expect(mesh.indices).toHaveLength(3 * 8)
})

test('a line joins its pieces at the points, without overlaps', () => {
  const mesh = lineData(
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    0.2,
  )
  expect(mesh.positions).toHaveLength(3 * 2 * 3)
  expect(front(mesh) / 2).toBeCloseTo(2 * 0.2)
})

test('a line that ends where it starts is closed without a notch', () => {
  const mesh = lineData(
    [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ],
    0.2,
  )
  const p = mesh.positions
  expect(p.slice(0, 6)).toEqual(p.slice(-6))
})

test('every second run of the pieces of a rim is left out, in all of its bands', () => {
  const { rim } = puckData(0, 1, 0.2, 0.1, 8)
  // two bands of 8 pieces, 2 triangles each
  expect(rim.indices).toHaveLength(2 * 8 * 6)
  const kept = dashesOf(rim.indices, 8, 2)
  expect(kept).toHaveLength(rim.indices.length / 2)
  // pieces 0, 1, 4 and 5 of the first band, and the same of the second
  const pieces = [0, 1, 4, 5, 8, 9, 12, 13]
  const expected = pieces.flatMap((i) => Array.from(rim.indices.slice(i * 6, i * 6 + 6)))
  expect(Array.from(kept)).toEqual(expected)
})

/** `lineData` as it was written with tuples and `flatMap`, to hold the faster one to. */
function lineDataBefore(points: Point[], width: number): Mesh {
  const half = width / 2
  const last = points.length - 1
  const found = points.slice(1).map(([bx, by], i): Point | undefined => {
    const [ax, ay] = points[i]!
    const length = Math.hypot(bx - ax, by - ay)
    return length > 1e-9 ? [(bx - ax) / length, (by - ay) / length] : undefined
  })
  const first = found.find(Boolean) ?? [1, 0]
  const dirs: Point[] = []
  for (const d of found) dirs.push(d ?? dirs.at(-1) ?? first)
  const closed =
    last > 1 &&
    Math.hypot(points[0]![0] - points[last]![0], points[0]![1] - points[last]![1]) < 1e-9
  const sides = points.flatMap((at, i): Point[] => {
    const ends = i === 0 || i === last
    const before = (closed && ends ? dirs[last - 1] : dirs[Math.max(0, i - 1)]) ?? first
    const after = (closed && ends ? dirs[0] : dirs[Math.min(last - 1, i)]) ?? first
    const [nx, ny] = [before[1] + after[1], -(before[0] + after[0])]
    const along = Math.hypot(nx, ny)
    const [mx, my] = along ? [nx / along, ny / along] : [before[1], -before[0]]
    const cut = Math.max(mx * before[1] - my * before[0], 0.25)
    const reach = half / cut
    return [
      [at[0] + mx * reach, at[1] + my * reach],
      [at[0] - mx * reach, at[1] - my * reach],
    ]
  })
  const indices = points.slice(1).flatMap((_, i) => {
    const a = 2 * i
    return [a, a + 2, a + 1, a + 1, a + 2, a + 3]
  })
  return {
    positions: new Float32Array(sides.flatMap(([x, y]) => [x, y, 0])),
    indices: new Uint32Array(indices),
  }
}

test('a line is the same mesh as the slower way of making it', () => {
  const ring = Array.from({ length: 9 }, (_, i): Point => {
    const a = (2 * Math.PI * (i % 8)) / 8
    return [Math.cos(a), Math.sin(a)]
  })
  const wave = Array.from({ length: 128 }, (_, i): Point => [i / 127, Math.sin(i / 5)])
  const spare: Point[] = [...wave.slice(0, 100), ...Array.from({ length: 28 }, () => wave[99]!)]
  const cases: Point[][] = [
    [],
    [[1, 2]],
    [
      [0, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [0, 0],
      [1, 0],
      [1, 0],
    ],
    [
      [1, 1],
      [1, 1],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [0, 0],
    ],
    ring,
    wave,
    spare,
  ]
  for (const points of cases)
    for (const width of [0.05, 1]) {
      const a = lineData(points, width)
      const b = lineDataBefore(points, width)
      expect([...a.positions]).toEqual([...b.positions])
      expect([...a.indices]).toEqual([...b.indices])
    }
})
