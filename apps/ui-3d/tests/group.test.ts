import { describe, expect, it } from 'vite-plus/test'
import { BALL, GRID, GROUP } from '../src/config.ts'
import { groupsOf, outline } from '../src/group.ts'
import { toWorld } from '../src/hex.ts'
import { node } from './graph.ts'

const dashes = (cells: { q: number; r: number }[]) =>
  outline(cells, 0).length / 3 / 2 / GROUP.points

const made = (id: string, fn?: string) => ({
  ...node(id),
  source: fn ? ({ fn } as never) : undefined,
})

describe('groupsOf', () => {
  it('takes nodes made in one function, two or more', () => {
    const groups = groupsOf({
      nodes: [made('a', 'tremolo'), made('b', 'tremolo'), made('c', 'other'), made('d')],
      edges: [],
    })
    expect(groups).toEqual([['a', 'b']])
  })
})

describe('groupsOf with nodes made of others', () => {
  it('is a node with the nodes that it is made of, and they are not in a group of their function', () => {
    const inside = (id: string) => ({ ...made(id, 'constructor'), within: 'tremolo' })
    const groups = groupsOf({
      nodes: [
        { ...node('tremolo'), members: ['amp', 'lfo'] },
        inside('amp'),
        inside('lfo'),
        made('x', 'constructor'),
        made('y', 'constructor'),
      ],
      edges: [],
    })
    expect(groups).toEqual([
      ['tremolo', 'amp', 'lfo'],
      ['x', 'y'],
    ])
  })
})

const called = (id: string, fn: string, call: number) =>
  ({ ...node(id), source: { fn }, via: [{ start: call }] }) as never

describe('groupsOf with calls', () => {
  it('is a group for each call of a function in setup, as an lfo in each effect', () => {
    const groups = groupsOf({
      nodes: [
        called('a', 'lfo', 1),
        called('b', 'lfo', 1),
        called('c', 'lfo', 2),
        called('d', 'lfo', 2),
      ],
      edges: [],
    })
    expect(groups).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })
})

describe('outline', () => {
  it('has a dash on every corner and the gaps in between: 5 to a side, 6 sides', () => {
    expect(dashes([{ q: 0, r: 0 }])).toBe(6 * GROUP.gaps)
  })

  it('keeps between the sides of the cell and the ring of a node', () => {
    const positions = outline([{ q: 0, r: 0 }], 0)
    const near = (Math.sqrt(3) / 2) * GRID.cell
    for (let i = 0; i < positions.length; i += 3) {
      const far = Math.hypot(positions[i]!, positions[i + 1]!)
      expect(far).toBeGreaterThan(BALL.radius)
      expect(far).toBeLessThan(near / Math.cos(Math.PI / 6))
    }
  })

  it('runs around cells together, and gives cells apart each an island', () => {
    const two = dashes([
      { q: 0, r: 0 },
      { q: 1, r: 0 },
    ])
    expect(two).toBe(10 * GROUP.gaps)
    const apart = dashes([
      { q: 0, r: 0 },
      { q: 3, r: 0 },
    ])
    expect(apart).toBe(12 * GROUP.gaps)
  })

  it('goes around a hole too', () => {
    const ring = [
      { q: 1, r: 0 },
      { q: 1, r: -1 },
      { q: 0, r: -1 },
      { q: -1, r: 0 },
      { q: -1, r: 1 },
      { q: 0, r: 1 },
    ]
    expect(dashes(ring)).toBe((18 + 6) * GROUP.gaps)
  })

  it('stays around the cells it was given', () => {
    const { x } = toWorld({ q: 5, r: 0 })
    const positions = outline([{ q: 5, r: 0 }], 0)
    for (let i = 0; i < positions.length; i += 3)
      expect(Math.abs(positions[i]! - x)).toBeLessThan(1)
  })
})
