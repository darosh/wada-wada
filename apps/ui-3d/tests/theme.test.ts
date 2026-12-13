import { expect, test } from 'vite-plus/test'
import { categoryNames, categoryOf } from '../src/category.ts'
import { themeNames, themeOf } from '../src/theme.ts'

test('every theme has every colour as hex', () => {
  expect(themeNames).toEqual(['neon', 'candy', 'matrix', 'honey', 'therapy', 'bw'])
  for (const name of themeNames) {
    const { categories, palette, code, ...colors } = themeOf(name)
    const typed = Object.values(categories).flatMap((one) => Object.values(one))
    expect(palette('Whatever')).toBe(categories.misc)
    for (const color of [
      ...Object.entries(colors)
        .filter(([, value]) => typeof value === 'string')
        .map(([, value]) => value as string),
      ...Object.values(code),
      ...typed,
    ])
      expect(color, name).toMatch(/^#[0-9a-f]{6}$/i)
  }
})

test('candy has a palette for every category, the other themes only misc', () => {
  const { palette, categories } = themeOf('candy')
  expect(Object.keys(categories).toSorted()).toEqual([...categoryNames].toSorted())
  expect(palette('OscillatorNode').ring).not.toBe(palette('GainNode').ring)
  expect(palette('GainNode')).toBe(palette('DelayNode'))
  // a type that no table knows
  expect(palette('Whatever')).toBe(categories.misc)
  for (const name of ['neon', 'matrix'] as const) {
    const theme = themeOf(name)
    expect(theme.palette('OscillatorNode'), name).toBe(theme.categories.misc)
  }
})

test('every type has a category, and an unknown one is misc', () => {
  expect(categoryOf('OscillatorNode')).toBe('source')
  expect(categoryOf('GainNode')).toBe('effect')
  expect(categoryOf('AudioDestinationNode')).toBe('destination')
  expect(categoryOf('Whatever')).toBe('misc')
})

/** How far a colour is from grey, near enough. */
const chroma = (hex: string) => {
  const parts = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  return Math.max(...parts) - Math.min(...parts)
}

test('what cannot be edited has a greyer colour of its own', () => {
  for (const name of themeNames) {
    const { palette, text, offText } = themeOf(name)
    for (const type of ['BiquadFilterNode', 'GainNode']) {
      const { off, control } = palette(type)
      expect(off, name).toMatch(/^#[0-9a-f]{6}$/i)
      // bw is grey throughout, so there it is only not more. candy is made of vivid colours
      // on purpose, and its `off` is as vivid as the rest: it is told apart by its shade.
      if (name === 'bw') expect(chroma(off), name).toBeLessThanOrEqual(chroma(control))
      else if (name !== 'candy') expect(chroma(off), name).toBeLessThan(chroma(control))
      if (name === 'candy') expect(off, name).not.toBe(control)
    }
    expect(offText, name).toMatch(/^#[0-9a-f]{6}$/i)
    expect(offText, name).not.toBe(text)
  }
})
