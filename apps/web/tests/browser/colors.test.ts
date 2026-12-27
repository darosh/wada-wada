import { afterEach, expect, test } from 'vite-plus/test'
import { appColors, PANEL_COLORS } from '../../src/colors.ts'

afterEach(() => {
  for (const name of PANEL_COLORS) document.documentElement.style.removeProperty(name)
})

test('the colours that a panel of a module is drawn with are those of the page, as the css says them', () => {
  document.documentElement.style.setProperty('--text', '#abcdef')
  document.documentElement.style.setProperty('--row-active', 'var(--text)')
  const colors = appColors()
  expect(colors['--text']).toBe('#abcdef')
  // a variable that names another is the other's value
  expect(colors['--row-active']).toBe('#abcdef')
  expect(
    Object.keys(colors).every(
      (k) => k === '--font' || (PANEL_COLORS as readonly string[]).includes(k),
    ),
  ).toBe(true)
  // the font of the page, which the panels are written in
  expect(colors['--font']).toBe(getComputedStyle(document.documentElement).fontFamily)
})
