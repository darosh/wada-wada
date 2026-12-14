import { expect, test } from 'vite-plus/test'
import { hubOf, iconOf } from '../src/nodes/icons.ts'
import { themeOf } from '../src/theme.ts'

const theme = themeOf('neon')

test('icons stay on the disc, and other types have none', () => {
  for (const type of [
    'AudioDestinationNode',
    'Instrument',
    'Clip',
    'AudioBufferSourceNode',
    'ChannelSplitterNode',
    'ChannelMergerNode',
  ]) {
    const shapes = iconOf(type, theme)!
    expect(shapes.length, type).toBeGreaterThan(0)
    expect(new Set(shapes.map((s) => s.key)).size, type).toBe(shapes.length)
    for (const { positions } of shapes)
      for (let i = 0; i < positions.length; i += 3)
        expect(Math.hypot(positions[i]!, positions[i + 1]!), type).toBeLessThan(0.75)
  }
  expect(iconOf('DelayNode', theme)).toBeUndefined()
})

// a mirror has the same points, with x negated, in any order
const points = (positions: ArrayLike<number>, flip: number) =>
  Array.from({ length: positions.length / 3 }, (_, k) =>
    [(flip * positions[3 * k]!).toFixed(4), positions[3 * k + 1]!.toFixed(4)].join(),
  ).toSorted()

const lines = (type: string, n: number) => iconOf(type, theme, 0, n)!

test('a split and a merge have no doubled points in a line', () => {
  for (const type of ['ChannelSplitterNode', 'ChannelMergerNode'])
    for (const { positions } of iconOf(type, theme, 0, 6)!) {
      // a ribbon has two vertices for each point of its line: no two points the same in a row
      for (let k = 6; k < positions.length; k += 6)
        expect(
          Math.hypot(positions[k]! - positions[k - 6]!, positions[k + 1]! - positions[k - 5]!),
        ).toBeGreaterThan(1e-6)
    }
})

test('a split and a merge draw one line for each channel, and are mirrors', () => {
  // the input, the bar with its two ends, and the lines between
  expect(lines('ChannelSplitterNode', 6)).toHaveLength(2 + 4)
  expect(lines('ChannelSplitterNode', 2)).toHaveLength(2)
  expect(lines('ChannelSplitterNode', 1)).toHaveLength(1)
  for (const n of [1, 2, 6, 32]) {
    const [a, b] = [lines('ChannelSplitterNode', n), lines('ChannelMergerNode', n)]
    for (const [i, { positions }] of a.entries())
      expect(points(b[i]!.positions, -1)).toEqual(points(positions, 1))
  }
})

test('a hub has a circle and a spoke for each node, up to a limit, and stays on the disc', () => {
  const palette = theme.palette('Tremolo')
  const sizes = [0, 1, 3, 7, 50].map((n) => hubOf(n, palette).length)
  expect(sizes).toEqual([1, 3, 7, 15, 25])
  for (const turn of [0, 37])
    for (const { positions } of hubOf(12, palette, turn))
      for (let i = 0; i < positions.length; i += 3)
        expect(Math.hypot(positions[i]!, positions[i + 1]!)).toBeLessThan(0.75)
})
