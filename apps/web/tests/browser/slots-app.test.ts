// The slots in the app: where an edit is kept, what the address says, and what the page tells.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import type * as Monaco from 'monaco-editor'
import { userEvent } from 'vite-plus/test/browser/context'
import { reveal } from './menu.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor!
const notice = () => document.querySelector('[data-note="notice"]')?.textContent ?? ''
const stored = (n: number) => JSON.parse(localStorage.getItem(`wada-wada:local:${n}`) ?? 'null')

describe('slots', () => {
  beforeAll(async () => {
    localStorage.clear()
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    history.replaceState(null, '', '#formant')
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    // the editor is made when the code is shown first
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(editor()).toBeTruthy(), 90_000)
    // it is shown after a few frames, with its tokens
    await vi.waitFor(() => expect(document.querySelector('[data-note="editor"]')).toBeNull())
  }, 150_000)

  test('an example is kept nowhere until it is changed', () => {
    expect(location.hash).toBe('#formant')
    expect(localStorage.getItem('wada-wada:local:1')).toBeNull()
  })

  test('the first change makes a slot, says so, and moves the address', async () => {
    editor().setValue(`${editor().getValue()}\n// mine\n`)
    await vi.waitFor(() => expect(location.hash).toBe('#local-1'))
    expect(stored(1).code).toContain('// mine')
    expect(stored(1).origin).toEqual({ example: 'formant' })
    expect(notice()).toContain('formant changed')
    expect(notice()).toContain('Local #1')
  })

  test('further changes go to the same slot', async () => {
    editor().setValue(`${editor().getValue()}// more\n`)
    await vi.waitFor(() => expect(stored(1).code).toContain('// more'))
    expect(location.hash).toBe('#local-1')
    expect(localStorage.getItem('wada-wada:local:2')).toBeNull()
  })

  test('a new file takes the next number', async () => {
    await reveal('File')
    await userEvent.click(one('[data-menu-item="New file"]'))
    await vi.waitFor(() => expect(location.hash).toBe('#local-2'))
    expect(notice()).toContain('Local #2')
    expect(stored(1).code).toContain('// more')
  })

  test('a slot that nothing was changed in is dropped on leaving it', async () => {
    await reveal('Local')
    await userEvent.click(one('[data-menu-item="#1 formant.js"]'))
    await vi.waitFor(() => expect(location.hash).toBe('#local-1'))
    expect(localStorage.getItem('wada-wada:local:2')).toBeNull()
    expect(editor().getValue()).toContain('// more')
    expect(notice()).toContain('Opened Local #1')
  })

  test('a slot can be deleted, and the page goes back to an example', async () => {
    await reveal('Local', 'Delete')
    await userEvent.click(
      [...document.querySelectorAll<HTMLElement>('[data-menu-item="#1 formant.js"]')].at(-1)!,
    )
    await vi.waitFor(() => expect(localStorage.getItem('wada-wada:local:1')).toBeNull())
    expect(location.hash).not.toMatch(/local/)
    expect(notice()).toContain('Deleted Local #1')
  })

  test('a message stays for 2 seconds at least, and goes with the next press', async () => {
    expect(notice()).toContain('Deleted Local #1')
    // a press at once does not take it away
    await userEvent.click(document.body)
    await new Promise((resolve) => setTimeout(resolve, 2200))
    // it was pressed on before the end of the 2 seconds, so it goes at the end of them
    expect(notice()).toBe('')
  })

  test('a message that nobody pressed on is still there after the 2 seconds', async () => {
    await reveal('File')
    await userEvent.click(one('[data-menu-item="New file"]'))
    await vi.waitFor(() => expect(notice()).toContain('New file'))
    await new Promise((resolve) => setTimeout(resolve, 2200))
    expect(notice()).not.toBe('')
    await userEvent.click(document.body)
    await vi.waitFor(() => expect(notice()).toBe(''))
  })
})
