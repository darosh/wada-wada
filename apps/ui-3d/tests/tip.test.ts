import { expect, test } from 'vite-plus/test'
import { TIP } from '../src/config.ts'
import { lettering, TIP_PIXELS } from '../src/nodes/tip.ts'

const make = (type: string, event?: object) =>
  ({ id: type, type, params: {}, props: {}, instances: {}, event }) as never
const saying = (text: string) =>
  [{ id: 'info:a', type: 'Info', event: { kind: 'info', text } }] as never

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

// --- an Info is drawn and wired as a tip is, with a text that comes and goes ---

test('a tip and an info say a text, and nothing else does', async () => {
  const { saysText, saysKind } = await import('../src/nodes/tip.ts')
  expect(['Tip', 'Info', 'GainNode', 'Slider'].map(saysText)).toEqual([true, true, false, false])
  expect(['tip', 'info', 'slider', undefined].map(saysKind)).toEqual([true, true, false, false])
})

test('an info is a kind of node with the look of a tip', async () => {
  const { kinds } = await import('../src/nodes/index.ts')
  expect(kinds.Info).toBe(kinds.Tip)
})

test('an info points at what it is about, as a tip does, and only a tip or an info goes into one', async () => {
  const { fits } = await import('../src/connect.ts')
  const info = make('Info', { kind: 'info', text: '' })
  const tip = make('Tip', { kind: 'tip', text: '' })
  const gain = make('GainNode')
  expect(fits(info, gain, 'in')).toBe(true)
  expect(fits(info, gain, 'param')).toBe(false)
  expect(fits(gain, info, 'in')).toBe(false)
  expect(fits(tip, info, 'in')).toBe(true)
  expect(fits(info, tip, 'in')).toBe(true)
})

test('the view is not rebuilt when the text of an info changes', async () => {
  const { signature } = await import('../src/view-math.ts')
  const info = (text: string) =>
    ({
      graph: {
        nodes: [{ id: 'info:a', type: 'Info', event: { kind: 'info', text } }],
        edges: [],
      },
      cells: {},
    }) as unknown as Parameters<typeof signature>[0]
  expect(signature(info('one'))).toBe(signature(info('two')))
})

test('an info with no text yet shows an ellipsis, and then what it said', async () => {
  const { eventValues } = await import('../src/scene-values.ts')
  const values = (text: string) =>
    eventValues('Info', { kind: 'info', text }, { running: true } as never)
  expect(values('')).toEqual({ text: '…' })
  expect(values('hi')).toEqual({ text: 'hi' })
})

test('an info follows what the code says now, without a rebuild', async () => {
  const { midiRefreshes } = await import('../src/scene-values.ts')
  const shown = { text: 'one' }
  expect(midiRefreshes(saying('two'), () => shown, undefined)).toEqual([
    ['info:a', { text: 'two' }],
  ])
  expect(midiRefreshes(saying('one'), () => shown, undefined)).toEqual([])
  expect(midiRefreshes(saying(''), () => ({ text: '…' }), undefined)).toEqual([])
})
