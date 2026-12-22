import { expect, test } from 'vite-plus/test'
import { TIP } from '../src/config.ts'
import { lettering, TIP_PIXELS } from '../src/nodes/tip.ts'

/** Letters as wide as they are high, over half. */
const width = (line: string, size: number) => line.length * size * 0.55

test('a single short word is as big as it can be', () => {
  expect(lettering('!', width)).toEqual({ size: TIP.maxFont, lines: ['!'] })
  const { size, lines } = lettering('Mind the gap, please', width)
  expect(size).toBeLessThan(TIP.maxFont)
  expect(lines.length).toBeLessThanOrEqual(2)
})

test('longer text gets smaller letters and never more than four lines', () => {
  const short = lettering('Turn the filter up', width)
  const long = lettering(
    'Turn the filter up slowly while the pad plays, and listen to the bass',
    width,
  )
  expect(long.size).toBeLessThan(short.size)
  expect(long.lines.length).toBeLessThanOrEqual(TIP.lines)
  for (const line of long.lines)
    expect(width(line, long.size)).toBeLessThanOrEqual(TIP_PIXELS.width)
  expect(long.lines.length * long.size * TIP.leading).toBeLessThanOrEqual(TIP_PIXELS.height)
})

test('text that fits at no size is cut with an ellipsis, and a long word is broken', () => {
  const text = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
  const cut = lettering(text, width)
  expect(cut.size).toBe(TIP.minFont)
  expect(cut.lines.length).toBeLessThanOrEqual(TIP.lines)
  expect(cut.lines.at(-1)).toMatch(/…$/)
  const broken = lettering('a'.repeat(40), width)
  expect(broken.lines.length).toBeGreaterThan(1)
  for (const line of broken.lines)
    expect(width(line, broken.size)).toBeLessThanOrEqual(TIP_PIXELS.width)
})

test('a blank text shows the default', () => {
  expect(lettering('   ', width).lines).toEqual(['!'])
})

test('the view is rebuilt when the text of a tip changes', async () => {
  const { signature } = await import('../src/view-math.ts')
  const tip = (text: string) =>
    ({
      graph: {
        nodes: [{ id: 'tip:tip', type: 'Tip', event: { kind: 'tip', text } }],
        edges: [],
      },
      cells: {},
    }) as unknown as Parameters<typeof signature>[0]
  expect(signature(tip('!'))).not.toBe(signature(tip('Mind the gap')))
  expect(signature(tip('!'))).toBe(signature(tip('!')))
})
