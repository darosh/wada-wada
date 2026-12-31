import { afterEach, describe, expect, test } from 'vite-plus/test'
import { DARK, editorSheet, pageTheme } from '../src/jig-theme.ts'

describe('pageTheme', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style')
  })

  test('is the dark default for a page that says no colours', () => {
    expect(pageTheme()).toEqual({ theme: DARK, fromApp: false })
  })

  test('reads what the app says, and keeps the default for what it leaves out', () => {
    const root = document.documentElement
    root.style.setProperty('--text', '#111')
    root.style.setProperty('--page-bg', '#fafafa')
    root.style.colorScheme = 'light'
    const { theme, fromApp } = pageTheme()
    expect(fromApp).toBe(true)
    expect(theme).toMatchObject({
      scheme: 'light',
      fg: '#111',
      well: '#fafafa',
      dim: DARK.dim,
      accent: DARK.accent,
      font: DARK.font,
    })
  })

  test('is dark when the page does not say light', () => {
    document.documentElement.style.setProperty('--text', '#eee')
    expect(pageTheme().theme.scheme).toBe('dark')
  })

  test('reads from the element it is given', () => {
    const el = document.createElement('div')
    el.style.setProperty('--text', 'red')
    el.style.setProperty('--font', 'serif')
    document.body.append(el)
    expect(pageTheme(el).theme).toMatchObject({ fg: 'red', font: 'serif' })
    el.remove()
  })
})

test('editorSheet names the colours of the theme as variables', () => {
  const sheet = editorSheet({ ...DARK, accent: '#abcdef' })
  expect(sheet).toContain('--accent:#abcdef')
  expect(sheet).toContain('--cut:#abcdef')
  expect(sheet).toContain('color-scheme:dark')
  expect(sheet.startsWith('<style>')).toBe(true)
})
