import { expect, test } from 'vite-plus/test'
import { hubOf, iconOf, matrixOf } from '../src/nodes/icons.ts'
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

const of = (input: number, buffer: number) => matrixOf({ input, buffer })

test('the matrix of a convolver follows the spec: the six cases, and what is out of range', () => {
  expect(of(1, 1)).toMatchObject({ inputs: 1, pills: 1, outputs: 1 })
  expect(of(1, 2)).toMatchObject({ inputs: 1, pills: 2, outputs: 2 })
  expect(of(2, 1)).toMatchObject({ inputs: 2, pills: 1, outputs: 2 })
  expect(of(2, 2)).toMatchObject({ inputs: 2, pills: 2, outputs: 2 })
  expect(of(2, 4)).toMatchObject({ inputs: 2, pills: 4, outputs: 2 })
  expect(of(1, 4)).toMatchObject({ inputs: 1, pills: 4, outputs: 2 })
  // a response of 3 or more than 4 is not valid: the nearest below, and none is shown as mono
  expect(of(1, 3).pills).toBe(2)
  expect(of(1, 9).pills).toBe(4)
  expect(of(0, 0)).toMatchObject({ inputs: 1, pills: 1, outputs: 1, empty: true })
  expect(of(5, 1).inputs).toBe(2)
})

test('the sign of a convolver stays on the disc, has no doubled points, and is dim without a response', () => {
  for (const input of [0, 1, 2, 3])
    for (const buffer of [0, 1, 2, 3, 4, 8]) {
      const shapes = iconOf('ConvolverNode', theme, 0, 6, { input, buffer })!
      expect(shapes.length).toBeGreaterThan(0)
      expect(new Set(shapes.map((s) => s.key)).size).toBe(shapes.length)
      for (const { positions } of shapes) {
        for (let i = 0; i < positions.length; i += 3)
          expect(Math.hypot(positions[i]!, positions[i + 1]!), `${input}/${buffer}`).toBeLessThan(
            0.75,
          )
        for (let k = 6; k < positions.length; k += 6)
          expect(
            Math.hypot(positions[k]! - positions[k - 6]!, positions[k + 1]! - positions[k - 5]!),
          ).toBeGreaterThan(1e-6)
      }
    }
  const dim = theme.palette('ConvolverNode').offText
  expect(
    iconOf('ConvolverNode', theme, 0, 6, { input: 1, buffer: 0 })!.every((s) => s.color === dim),
  ).toBe(true)
  expect(
    iconOf('ConvolverNode', theme, 0, 6, { input: 1, buffer: 1 })!.some((s) => s.color === dim),
  ).toBe(false)
})

const count = (input: number, buffer: number) =>
  iconOf('ConvolverNode', theme, 0, 6, { input, buffer })!.length

test('a convolver draws a circle for each channel in and out, and a pill for each of the response', () => {
  // more channels, more parts
  expect(count(1, 1)).toBeLessThan(count(2, 2))
  expect(count(2, 2)).toBeLessThan(count(2, 4))
})
