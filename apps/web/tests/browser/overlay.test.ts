// The 3D view with the editor over it. Needs no examples.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import type * as Monaco from 'monaco-editor'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { exampleNames, loadExample, reveal } from './menu.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor
/** Monaco is loaded when the editor is first shown. */
const there = () => vi.waitFor(() => expect(editor()).toBeTruthy(), 90_000)
const code = () => editor()!.getValue()
const picked = () => location.hash
const hidden = () => one('.over').classList.contains('hidden')

describe('overlay', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  })

  test('it is hidden at first and lets the pointer through to the 3D view', async () => {
    expect(hidden()).toBe(true)
    await userEvent.click(one('canvas'))
    expect(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName).toBe('CANVAS')
  })

  test('Monaco is only loaded when the editor is first shown', async () => {
    expect(editor()).toBeUndefined()
    // what is shown until it is there. Looked at now: once asked for, it may be there at once
    expect(one('[data-note="editor"]').getAttribute('aria-label')).toBe('Loading editor')
    // keys typed while it is on its way change nothing: all in one go, so that it cannot
    // have loaded in between
    const before = picked()
    for (const key of ['Escape', 'm']) dispatchEvent(new KeyboardEvent('keydown', { key }))
    await Promise.resolve()
    expect(picked()).toBe(before)
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.waitFor(() => expect(hidden()).toBe(true))
    await userEvent.keyboard('{Escape}')
    await there()
    // shown only after a few frames, so that its first paint is not seen
    await vi.waitFor(() => expect(document.querySelector('[data-note="editor"]')).toBeNull())
    await userEvent.keyboard('{Escape}')
    if (!hidden()) await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(true)
  }, 150_000)

  test('typed letters are letters, and Space does not run, while typing', async () => {
    await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(false)
    await userEvent.click(one('.monaco-editor .view-lines'))
    await userEvent.keyboard('d')
    expect(hidden()).toBe(false)
    const frames = document.querySelectorAll('iframe').length
    await userEvent.keyboard(' ')
    await sleep(500)
    expect(document.querySelectorAll('iframe')).toHaveLength(frames)
    // what was typed would be a syntax error for the next run
    await userEvent.keyboard('{Backspace}{Backspace}')
  })

  test('Ctrl/Cmd+Enter applies what was typed, and adds no line', async () => {
    if (hidden()) await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(false)
    await userEvent.click(one('.monaco-editor .view-lines'))
    const before = code()
    const mac = /mac/i.test(navigator.platform)
    await userEvent.keyboard(mac ? '{Meta>}{Enter}{/Meta}' : '{Control>}{Enter}{/Control}')
    await sleep(100)
    expect(code()).toBe(before)
  })

  test('Escape shows the editor alone over the 3D view, to type in, until Escape', async () => {
    // out of the editor, where the test before left the cursor
    if (!hidden()) await userEvent.keyboard('{Escape}')
    if (!hidden()) await userEvent.keyboard('{Escape}')
    const before = code()
    // the first Escape may only clear what the test before selected
    await userEvent.keyboard('{Escape}')
    if (hidden()) await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(false)
    expect(hidden()).toBe(false)
    await vi.waitFor(() =>
      expect(one('.monaco-editor').contains(document.activeElement)).toBe(true),
    )
    // the letter that opened it is not in the code
    expect(code()).toBe(before)
    // the rest of the page is still the 3D view
    expect(document.elementFromPoint(innerWidth - 20, 60)?.tagName).toBe('CANVAS')
    await page.screenshot({ path: '__screenshots__/editor.png' })
    // while typing, e is a letter
    await userEvent.keyboard('e')
    expect(code()).not.toBe(before)
    await userEvent.keyboard('{Backspace}')
    // the first may only close the completions that the letter brought up
    await userEvent.keyboard('{Escape}')
    if (!hidden()) await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(true)
    await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(false)
    await userEvent.keyboard('{Escape}')
    if (!hidden()) await userEvent.keyboard('{Escape}')
    expect(hidden()).toBe(true)
  })

  test('what runs in the sandbox is not marked as wrong, a mistyped name is', async () => {
    await userEvent.keyboard('{Escape}')
    const host = one('.editor .host') as HTMLElement & { markers: () => { message: string }[] }
    const before = code()
    editor()!.setValue(`const ctx = new AudioContext()
await ctx.audioWorklet.addModule('noise.js')
const synth = new Tone.Synth()
const filter = ctx.createBiquadFilter()
filter.frequnecy.value = 800

/// noise.js
class Noise extends AudioWorkletProcessor {
  process() {
    return currentTime < sampleRate
  }
}
registerProcessor('noise', Noise)
`)
    await vi.waitFor(() => expect(host.markers().length).toBeGreaterThan(0), 20_000)
    await sleep(1000)
    expect(host.markers().map((m) => m.message)).toEqual([expect.stringContaining('frequnecy')])
    editor()!.setValue(before)
  }, 40_000)

  test('Space stops and runs, once, also with a button focused', async () => {
    if (!hidden()) await userEvent.keyboard('{Escape}')
    // one button plays and stops
    if (document.querySelector('[data-action="stop"]'))
      await userEvent.click(one('[data-action="stop"]'))
    await userEvent.click(one('[data-action="run"]'))
    await sleep(1000)
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    // the Run button still has focus: a click from Space would run again
    await userEvent.keyboard(' ')
    await sleep(500)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
    await userEvent.keyboard(' ')
    await sleep(1000)
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
  })

  test('the hexagon opens a menu, of switches with their keys, and an example goes into the address', async () => {
    await reveal('View')
    const item = (label: string) => one(`[data-menu-item="${label}"]`)
    expect(item('Grid').getAttribute('aria-checked')).toBe('true')
    expect(item('Grid').textContent).toContain('G')
    await userEvent.click(item('Grid'))
    // a switch leaves the menu open
    expect(item('Grid').getAttribute('aria-checked')).toBe('false')
    await userEvent.click(item('Grid'))
    // closed by the second press on the hexagon
    await userEvent.click(one('[data-action="menu"]'))
    expect(document.querySelector('[data-menu]')).toBeNull()
    // the fixtures and the ones of the developer are not for this
    const names = (await exampleNames()).filter((name) => !/^(test|dev)\//.test(name))
    if (!names.length) return
    expect(document.querySelector('[data-menu]')).toBeNull()
    const before = location.hash
    await loadExample(names.at(-1)!)
    expect(location.hash).toBe(`#${encodeURIComponent(names.at(-1)!)}`)
    expect(document.querySelector('[data-menu]')).toBeNull()
    history.replaceState(null, '', before || location.pathname)
  })
})
