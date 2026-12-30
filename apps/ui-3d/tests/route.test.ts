import { nearestFree } from '../src/footprint.ts'
import { expect, test } from 'vite-plus/test'
import { fromWorld, toWorld } from '../src/hex.ts'
import { layoutGraph, pinned } from '../src/layout.ts'
import { endsOf, linkEnd, portsOf } from '../src/ports.ts'
import { BALL } from '../src/config.ts'
import { pathBetween, shifted, type End } from '../src/route.ts'
import type { Vec3 } from '../src/line.ts'
import { edge, node } from './graph.ts'

const TUBE = 0.028

const end = (q: number, r: number, toward: { q: number; r: number }, reach = 0.49): End => {
  const center = toWorld({ q, r })
  const there = toWorld(toward)
  const angle = Math.atan2(there.y - center.y, there.x - center.x)
  return {
    center,
    angle,
    at: [center.x + reach * Math.cos(angle), center.y + reach * Math.sin(angle), 0],
  }
}

/** How close a path comes to the middle of a node. */
const closest = (path: Vec3[], { x, y }: { x: number; y: number }) =>
  Math.min(...path.map((p) => Math.hypot(p[0] - x, p[1] - y, p[2])))

test('world points give back their cell', () => {
  for (const hex of [
    { q: 0, r: 0 },
    { q: 3, r: -2 },
    { q: -4, r: 5 },
  ]) {
    const { x, y } = toWorld(hex)
    expect(fromWorld(x + 0.3, y - 0.3)).toEqual(hex)
  }
})

test('the nearest free cell skips taken ones', () => {
  expect(nearestFree({ x: 0.1, y: 0 }, new Set())).toEqual({ q: 0, r: 0 })
  expect(nearestFree({ x: 0.5, y: 0.2 }, new Set(['0,0']))).toEqual({ q: 1, r: 0 })
})

test('pinned nodes keep their cell and push others aside', () => {
  const auto = new Map([
    ['a', { q: 0, r: 0 }],
    ['b', { q: 1, r: 0 }],
  ])
  const cells = pinned(
    auto,
    new Map([
      ['b', { q: 0, r: 0 }],
      ['gone', { q: 5, r: 5 }],
    ]),
  )
  expect(cells.get('b')).toEqual({ q: 0, r: 0 })
  expect(cells.get('a')).not.toEqual({ q: 0, r: 0 })
  expect([...cells.keys()].toSorted((x, y) => x.localeCompare(y))).toEqual(['a', 'b'])
})

test('a clear link is a plain curve', () => {
  const a = { q: 0, r: 0 }
  const b = { q: 1, r: 0 }
  const path = pathBetween(end(0, 0, b), end(1, 0, a, 0.56), [toWorld(a), toWorld(b)])
  expect(path.routed).toBe(false)
  expect(path.points).toHaveLength(32)
})

// the cells in a row straight up, and the diagonal row with two between the ends
test.each([
  [{ q: 0, r: 2 }, [{ q: 0, r: 1 }]],
  [
    { q: 3, r: 0 },
    [
      { q: 1, r: 0 },
      { q: 2, r: 0 },
    ],
  ],
  [
    { q: 4, r: -2 },
    [
      { q: 1, r: 0 },
      { q: 2, r: -1 },
      { q: 3, r: -1 },
    ],
  ],
  [
    { q: -2, r: 1 },
    [
      { q: -1, r: 0 },
      { q: -1, r: 1 },
    ],
  ],
])('a link to %o goes around the balls in the way', (to, between) => {
  const from = { q: 0, r: 0 }
  const a = end(0, 0, to)
  const b = end(to.q, to.r, from, 0.56)
  const centers = [from, to, ...between].map(toWorld)
  const { points: path } = pathBetween(a, b, centers)
  expect(path[0]).toEqual(a.at)
  expect(path.at(-1)).toEqual(b.at)
  for (const hex of between) expect(closest(path, toWorld(hex))).toBeGreaterThan(BALL.radius + TUBE)
  // and it does not turn back into the balls it joins
  const outside = path.slice(8, -8)
  for (const hex of [from, to]) expect(closest(outside, toWorld(hex))).toBeGreaterThan(BALL.radius)
})

test('a link around the balls between floors rises with the way, not at its ends only', () => {
  const from = { q: 0, r: 0 }
  const to = { q: 2, r: 0 }
  const a = end(0, 0, to)
  const b = end(2, 0, from, 0.56)
  a.at[2] = 0
  b.at[2] = 3
  const { points: path, routed } = pathBetween(a, b, [from, to, { q: 1, r: 0 }].map(toWorld))
  expect(routed).toBe(true)
  expect(path[0]![2]).toBe(0)
  expect(path.at(-1)![2]).toBe(3)
  // no jump: the largest step in height is a small part of the climb
  const steps = path.slice(1).map((p, i) => p[2] - path[i]![2])
  expect(Math.max(...steps)).toBeLessThan(0.3)
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
})

test('shifting an end moves that end and leaves the far one', () => {
  const path: Vec3[] = Array.from({ length: 21 }, (_, i) => [i / 5, 0, 0])
  const moved = shifted(path, [0, 1, 0], [0, 0, 1])
  expect(moved[0]).toEqual([0, 1, 0])
  expect(moved.at(-1)).toEqual([4, 0, 1])
  expect(moved[10]).toEqual([2, 0, 0])
})

/** The sharpest turn between two pieces of a path, in degrees. */
const sharpest = (path: Vec3[]) =>
  Math.max(
    ...path.slice(2).map((c, i) => {
      const [a, b] = [path[i]!, path[i + 1]!]
      const one = Math.atan2(b[1] - a[1], b[0] - a[0])
      const two = Math.atan2(c[1] - b[1], c[0] - b[0])
      return Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one))) * (180 / Math.PI)
    }),
  )

test('in a crowded graph no link has a kink or crosses another ball', () => {
  const ids = Array.from({ length: 9 }, (_, i) => `n${i}`)
  const graph = {
    nodes: [node('out', 'AudioDestinationNode', 1, 0), ...ids.map((id) => node(id))],
    edges: [
      ...ids.slice(0, 6).map((id) => edge(id, 'out')),
      edge('n6', 'n0'),
      edge('n7', 'n3', 'gain'),
      edge('n6', 'n3', 'gain'),
      edge('n8', 'n1'),
      edge('n0', 'n3'),
      edge('n6', 'n8', 'gain'),
    ],
  }
  const centers = new Map([...layoutGraph(graph)].map(([id, hex]) => [id, toWorld(hex)]))
  const ports = portsOf(graph, centers)
  const endAt = (id: string, name: string): End => {
    const port = ports.get(id)!.find((p) => p.id === name)!
    return { center: port.center, angle: port.angle, at: linkEnd(port) }
  }
  const found = graph.edges.map((e) => {
    const names = endsOf(e)
    const { points: path } = pathBetween(endAt(e.from, names.from), endAt(e.to, names.to), [
      ...centers.values(),
    ])
    const others = [...centers].filter(([id]) => id !== e.from && id !== e.to)
    return {
      id: e.id,
      kink: sharpest(path) > 35,
      crosses: others.some(([, c]) => closest(path, c) <= BALL.radius + TUBE),
    }
  })
  expect(found.filter((f) => f.kink || f.crosses)).toEqual([])
})

/** An end at the cell and facing that many degrees. */
const facing = ([q, r, degrees]: [number, number, number], reach: number): End => {
  const center = toWorld({ q, r })
  const angle = (degrees * Math.PI) / 180
  return {
    center,
    angle,
    at: [center.x + reach * Math.cos(angle), center.y + reach * Math.sin(angle), 0],
  }
}

/** A link between two cells whose ports point these ways, past other nodes. */
function between(
  from: [number, number, number],
  to: [number, number, number],
  others: [number, number][],
) {
  const [a, b] = [facing(from, 0.49), facing(to, 0.56)]
  const centers = [a.center, b.center, ...others.map(([q, r]) => toWorld({ q, r }))]
  return { a, b, path: pathBetween(a, b, centers).points }
}

// from the drone example: the output faces right, and what it feeds is up and to the left
test('a link that leaves the wrong way goes around its own node, not through it', () => {
  const { a, b, path } = between([0, 0, 0], [-1, 1, -30], [])
  for (const { center } of [a, b]) expect(closest(path, center)).toBeGreaterThan(0.46)
  const over = path.filter((p) => Math.abs(p[0] - a.center.x) < 0.1)
  expect(over.length).toBeGreaterThan(0)
  for (const p of over) expect(p[1] - a.center.y).toBeGreaterThan(BALL.radius)
})

// from the tone example
test('a link around a node goes through the middles of its sides', () => {
  const { path } = between(
    [0, 0, 60],
    [0, 2, -60],
    [
      [0, 1],
      [1, 0],
      [1, 1],
    ],
  )
  for (const other of [
    { q: 1, r: 0 },
    { q: 1, r: 1 },
  ]) {
    const [one, two] = [toWorld({ q: 0, r: 1 }), toWorld(other)]
    expect(closest(path, { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 })).toBeLessThan(0.05)
  }
})

// from the formant example: an input that faces up and left, with a link that comes from below
test('a routed link does not hook into a port that faces away from it', () => {
  const { path } = between([-2, 0, 60], [-1, 1, 150], [[-2, 1]])
  expect(sharpest(path)).toBeLessThan(20)
})

/** The sides of the cells of this size are this far from the middle. */
const ROUND = Math.sqrt(3) / 2

// an output that faces up, feeding the neighbour down and to the right
test('a link around a node copies the circle that touches its sides', () => {
  const { a, path } = between(
    [0, 0, 90],
    [1, -1, 150],
    [
      [0, 1],
      [-1, 1],
    ],
  )
  const from = (p: Vec3) => Math.hypot(p[0] - a.center.x, p[1] - a.center.y)
  const degrees = (p: Vec3) => (Math.atan2(p[1] - a.center.y, p[0] - a.center.x) * 180) / Math.PI
  const middle = path.filter((p) => degrees(p) > -10 && degrees(p) < 65)
  expect(middle.length).toBeGreaterThan(8)
  for (const p of middle) expect(Math.abs(from(p) - ROUND)).toBeLessThan(0.01)
  const touch = { x: ROUND * Math.cos(-Math.PI / 6), y: ROUND * Math.sin(-Math.PI / 6) }
  expect(closest(path, touch)).toBeLessThan(0.09)
  expect(sharpest(path)).toBeLessThan(8)
})

// an output that faces right, feeding the neighbour down and to the right: clear of the
// balls, but still round it
test('a link whose port faces well away from the other end copies the circle too', () => {
  const { a, path } = between([0, 0, 0], [1, -1, 120], [[1, 0]])
  const on = path.filter((p) => {
    const degrees = (Math.atan2(p[1] - a.center.y, p[0] - a.center.x) * 180) / Math.PI
    return degrees > -45 && degrees < -10
  })
  expect(on.length).toBeGreaterThan(3)
  for (const p of on)
    expect(Math.abs(Math.hypot(p[0] - a.center.x, p[1] - a.center.y) - ROUND)).toBeLessThan(0.01)
})

test('long links across a big graph are still quick to route', () => {
  let seed = 11
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const taken = new Map<string, [number, number]>()
  while (taken.size < 60) {
    const q = random(40)
    const r = random(40) - (q >> 1)
    taken.set(`${q},${r}`, [q, r])
  }
  const cells = [...taken.values()]
  const centers = cells.map(([q, r]) => toWorld({ q, r }))
  const started = performance.now()
  for (let i = 0; i < 12; i++) {
    const [one, two] = [cells[i]!, cells[59 - i]!]
    // ports that face away, so that every link is routed
    const a = facing([...one, 90], 0.49)
    const b = facing([...two, 90], 0.56)
    expect(pathBetween(a, b, centers).points.length).toBeGreaterThan(32)
  }
  expect(performance.now() - started).toBeLessThan(600)
}, 120_000)

// the two cells of a wide node are two balls to a link
test('a link from one side of a wide node to the other goes around it', () => {
  const [left, right] = [toWorld({ q: 0, r: 0 }), toWorld({ q: 1, r: 0 })]
  const a: End = { center: left, angle: Math.PI, at: [left.x - 0.49, left.y, 0] }
  const b = facing([3, 0, 180], 0.56)
  const path = pathBetween(a, b, [left, right, b.center]).points
  for (const center of [left, right]) expect(closest(path, center)).toBeGreaterThan(0.46)
})
