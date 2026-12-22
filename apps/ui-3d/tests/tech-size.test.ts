import { expect, test } from 'vite-plus/test'
import { TECH } from '../src/config.ts'
import { clearSizes, sizeOf } from '../src/tech/size.ts'
import { node } from './graph.ts'

const withParams = (id: string, names: string[], type = 'GainNode') => ({
  ...node(id, type),
  params: Object.fromEntries(names.map((n) => [n, { calls: {}, sources: [] }])),
})

test('height is half a row of padding each side, the header, and with params a separator and a row for each', () => {
  clearSizes()
  const size = sizeOf(withParams('a', ['x', 'y', 'z'], 'Unknown'))
  expect(size.height).toBe(2 * TECH.pad + TECH.header + TECH.separator + 3)
  expect(size.rows).toEqual(['x', 'y', 'z'])
  // without params no separator
  expect(sizeOf(withParams('b', [], 'Unknown')).height).toBe(2 * TECH.pad + TECH.header)
})

test('between the name and the type there are at least 2 rows, and the padding on each side', () => {
  clearSizes()
  const named = withParams('ab', [], 'Unknown')
  const size = sizeOf(named)
  const letters = ('ab'.length + 'Unknown'.length) * TECH.charWidth
  expect(size.width).toBe(Math.ceil(letters + 2 + 2 * TECH.pad))
  // a name with a slash is written with room around it, so it is wider
  expect(sizeOf(withParams('a/b', [], 'Unknown')).width).toBeGreaterThanOrEqual(
    Math.ceil(('a / b'.length + 'Unknown'.length) * TECH.charWidth + 2 + 2 * TECH.pad),
  )
})

test('width is whole rows, at least the least, and grows with a long name', () => {
  clearSizes()
  const small = sizeOf(withParams('a', ['x'], 'Unknown'))
  expect(Number.isInteger(small.width)).toBe(true)
  const long = sizeOf(withParams('a'.repeat(60), ['x'], 'Unknown'))
  expect(Number.isInteger(long.width)).toBe(true)
  expect(long.width).toBeGreaterThan(small.width)
})

test('the same params give the very same size, whatever else the node says', () => {
  clearSizes()
  const a = withParams('a', ['x'], 'Unknown')
  const b = { ...a, props: { type: [] } }
  expect(sizeOf(b)).toBe(sizeOf(a))
})

test('a collapsed node is smaller', () => {
  clearSizes()
  const a = withParams('a', ['x', 'y', 'z'], 'Unknown')
  expect(sizeOf(a, true).height).toBeLessThan(sizeOf(a).height)
})

test('params of the type are listed even when the code never used them', () => {
  clearSizes()
  expect(sizeOf(node('o', 'OscillatorNode')).rows).toEqual(['frequency', 'detune'])
})
