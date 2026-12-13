import { expect, test } from 'vite-plus/test'
import { cursorCss, cursorNames } from '../src/cursor.ts'
import { themeOf } from '../src/theme.ts'

test('every cursor is an image with a hotspot and a fallback, in the colours of the theme', () => {
  for (const name of cursorNames) {
    const css = cursorCss(name, themeOf('neon'))
    expect(css).toMatch(/^url\("data:image\/svg\+xml,[^"]+"\) \d+ \d+, [a-z-]+$/)
    expect(cursorCss(name, themeOf('matrix'))).not.toBe(css)
  }
})

test('what cannot be changed has the cursor of that, not the arrow', () => {
  expect(cursorNames).toContain('disabled')
  expect(cursorCss('disabled', themeOf('neon'))).toContain('not-allowed')
})
