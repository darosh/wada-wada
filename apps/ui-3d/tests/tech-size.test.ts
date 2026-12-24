import { expect, test } from 'vite-plus/test'
import { TECH } from '../src/config.ts'
import { clearSizes, sizeOf, textLines } from '../src/tech/size.ts'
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

// --- a tip and an info have a text where the other boxes have params ---

test('a tip and an info have the room for a text, however long it is', () => {
  clearSizes()
  for (const type of ['Tip', 'Info']) {
    const short = sizeOf({ ...node('t', type), event: { kind: 'tip', text: 'a' } as never })
    const long = sizeOf({
      ...node('t', type),
      event: { kind: 'tip', text: 'word '.repeat(99) } as never,
    })
    expect(short.text).toBe(TECH.textRows)
    expect(short.rows).toEqual([])
    expect(short.height).toBe(2 * TECH.pad + TECH.header + TECH.separator + TECH.textRows)
    expect(short.width).toBeGreaterThanOrEqual(
      Math.ceil(TECH.textChars * TECH.charWidth + 2 * TECH.pad),
    )
    expect(long).toEqual(short)
  }
  // folded away, only the header is left
  expect(sizeOf(node('t', 'Tip'), true).height).toBe(2 * TECH.pad + TECH.header)
  expect(sizeOf(node('g', 'GainNode')).text).toBe(0)
})

test('a text is broken into the lines of the box, and cut with an ellipsis', () => {
  expect(textLines('Mind the gap', 8, 3)).toEqual(['Mind the', 'gap'])
  expect(textLines('', 8, 3)).toEqual([])
  expect(textLines('first\nsecond', 20, 3)).toEqual(['first', 'second'])
  expect(textLines('abcdefghijkl', 5, 3)).toEqual(['abcde', 'fghij', 'kl'])
  const cut = textLines('one two three four five six seven', 9, 2)
  expect(cut).toHaveLength(2)
  expect(cut[1]!.endsWith('…')).toBe(true)
  expect(cut[1]!.length).toBeLessThanOrEqual(9)
})
