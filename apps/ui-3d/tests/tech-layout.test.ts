import { expect, test } from 'vite-plus/test'
import { TECH } from '../src/config.ts'
import { clearPlaced, placeBoxes, type Placed } from '../src/tech/layout.ts'
import { clearSizes } from '../src/tech/size.ts'
import { graph } from './graph.ts'

const apart = (a: Placed, b: Placed) =>
  a.x + a.width + TECH.gap <= b.x ||
  b.x + b.width + TECH.gap <= a.x ||
  a.y + a.height + TECH.gap <= b.y ||
  b.y + b.height + TECH.gap <= a.y

const allApart = (boxes: Map<string, Placed>) => {
  const list = [...boxes.values()]
  return list.every((a, i) => list.slice(i + 1).every((b) => apart(a, b)))
}

test('boxes are apart by the gap, on whole rows', () => {
  clearSizes()
  clearPlaced()
  const ids = Array.from({ length: 8 }, (_, i) => `n${i}`)
  const boxes = placeBoxes(
    graph(
      ['out', ...ids],
      ids.map((id) => [id, 'out']),
    ),
  )
  expect(boxes.size).toBe(9)
  expect(allApart(boxes)).toBe(true)
  for (const b of boxes.values()) expect([b.x, b.y].every(Number.isInteger)).toBe(true)
})

test('boxes that are next to each other are the gap apart, and no more', () => {
  clearSizes()
  clearPlaced()
  const boxes = placeBoxes(
    graph(
      ['out', 'a', 'b'],
      [
        ['a', 'b'],
        ['b', 'out'],
      ],
    ),
  )
  const [a, b, out] = ['a', 'b', 'out'].map((id) => boxes.get(id)!) as [Placed, Placed, Placed]
  expect(b.x - (a.x + a.width)).toBe(TECH.gap)
  expect(out.x - (b.x + b.width)).toBe(TECH.gap)
})

test('boxes of odd and even sizes settle, and do not step back and forth round their goal', () => {
  clearSizes()
  clearPlaced()
  const ids = Array.from({ length: 12 }, (_, i) => `node-${'x'.repeat(i)}`)
  const boxes = placeBoxes(
    graph(
      ['out', ...ids],
      ids.map((id) => [id, 'out']),
    ),
  )
  expect(boxes.size).toBe(13)
  expect(allApart(boxes)).toBe(true)
})

test('a chain keeps its order along x', () => {
  clearPlaced()
  const boxes = placeBoxes(
    graph(
      ['out', 'a', 'b'],
      [
        ['a', 'b'],
        ['b', 'out'],
      ],
    ),
  )
  expect(boxes.get('a')!.x).toBeLessThan(boxes.get('b')!.x)
  expect(boxes.get('b')!.x).toBeLessThan(boxes.get('out')!.x)
})

test('the same structure gives the same map, other edges a new one', () => {
  clearPlaced()
  const g = graph(['out', 'a'], [['a', 'out']])
  const first = placeBoxes(g)
  expect(placeBoxes(structuredClone(g))).toBe(first)
  expect(placeBoxes(graph(['out', 'a'], []))).not.toBe(first)
})

test('floors are laid out apart from each other', () => {
  clearPlaced()
  const g = graph(
    ['out', 'a', 'b'],
    [
      ['a', 'out'],
      ['b', 'out'],
    ],
  )
  const boxes = placeBoxes(g, new Map([['b', 1]]))
  const same = [...placeBoxes(g).values()]
  expect(
    allApart(
      new Map([
        ['out', boxes.get('out')!],
        ['a', boxes.get('a')!],
      ]),
    ),
  ).toBe(true)
  expect(same.length).toBe(3)
})

test('nothing, and one node', () => {
  clearPlaced()
  expect(placeBoxes(graph([], [])).size).toBe(0)
  expect(placeBoxes(graph(['solo'], [])).size).toBe(1)
})

test('nodes without any link to a destination still get a place', () => {
  clearPlaced()
  const boxes = placeBoxes(
    graph(
      ['out', 'a', 'x', 'y'],
      [
        ['a', 'out'],
        ['x', 'y'],
      ],
    ),
  )
  expect(boxes.size).toBe(4)
  expect(allApart(boxes)).toBe(true)
})
