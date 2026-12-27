// The tooltip that stands in for the browser's own `title` one.
import { afterEach, beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { HIDE_DELAY, SHOW_DELAY, installTooltip, pinTooltip } from '../../src/tooltip.ts'
import '../../src/app.css'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const over = (element: Element) =>
  element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
const tip = () => document.querySelector<HTMLElement>('.wada-tip')
const shown = () => tip()?.classList.contains('on') === true

describe('tooltip', () => {
  let a: HTMLButtonElement
  let b: HTMLButtonElement
  beforeAll(() => {
    installTooltip()
    a = document.createElement('button')
    a.title = 'Mute (M)'
    a.textContent = ''
    b = document.createElement('button')
    b.title = 'Add node'
    b.style.marginLeft = '200px'
    document.body.append(a, b)
  })
  afterEach(async () => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await sleep(0)
  })

  test('waits to show, takes the title over, and splits off the key', async () => {
    over(a)
    expect(a.hasAttribute('title')).toBe(false)
    await sleep(SHOW_DELAY / 2)
    expect(shown()).toBe(false)
    await vi.waitFor(() => expect(shown()).toBe(true))
    expect(tip()!.querySelector('span')!.textContent).toBe('Mute')
    expect(tip()!.querySelector('kbd')!.textContent).toBe('M')
  })

  test('moves to the next target within the hide time, at once and sliding', async () => {
    over(a)
    await vi.waitFor(() => expect(shown()).toBe(true))
    const first = tip()!.style.transform
    over(document.body)
    await sleep(HIDE_DELAY / 3)
    over(b)
    expect(shown()).toBe(true)
    expect(tip()!.classList.contains('slide')).toBe(true)
    expect(tip()!.style.transform).not.toBe(first)
    expect(tip()!.querySelector('span')!.textContent).toBe('Add node')
  })

  test('hides after the hide time, and comes back in its place, without a slide', async () => {
    over(a)
    await vi.waitFor(() => expect(shown()).toBe(true))
    over(document.body)
    await vi.waitFor(() => expect(shown()).toBe(false))
    over(b)
    await sleep(SHOW_DELAY / 2)
    expect(shown()).toBe(false)
    await vi.waitFor(() => expect(shown()).toBe(true))
    expect(tip()!.classList.contains('slide')).toBe(false)
  })

  test('a press hides it and keeps it from coming', async () => {
    over(a)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await sleep(SHOW_DELAY + 100)
    expect(shown()).toBe(false)
  })

  test('a pinned one shows at once and stays through typing and the pointer leaving, until it is unpinned', async () => {
    a.title = 'Code changed, apply (⌘↵)'
    pinTooltip(a)
    expect(shown()).toBe(true)
    expect(tip()!.querySelector('span')!.textContent).toBe('Code changed, apply')
    expect(tip()!.querySelector('kbd')!.textContent).toBe('⌘↵')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    over(document.body)
    await sleep(HIDE_DELAY * 2)
    expect(shown()).toBe(true)
    // new text, same place
    a.title = 'Pending changes, restart (⌘↵)'
    pinTooltip(a)
    expect(tip()!.querySelector('span')!.textContent).toBe('Pending changes, restart')
    pinTooltip(undefined)
    expect(shown()).toBe(false)
  })

  test('another tooltip takes a pinned one over, and it is not pinned after', async () => {
    a.title = 'Code changed, apply (⌘↵)'
    pinTooltip(a)
    over(b)
    expect(tip()!.querySelector('span')!.textContent).toBe('Add node')
    over(document.body)
    await vi.waitFor(() => expect(shown()).toBe(false))
  })

  test('goes with the buttons when the user is idle, a pinned one too, and comes back', async () => {
    a.title = 'Code changed, apply (⌘↵)'
    pinTooltip(a)
    document.documentElement.setAttribute('data-idle', '')
    await vi.waitFor(() => expect(getComputedStyle(tip()!).opacity).toBe('0'))
    document.documentElement.removeAttribute('data-idle')
    await vi.waitFor(() => expect(getComputedStyle(tip()!).opacity).toBe('1'))
    pinTooltip(undefined)
  })

  test('a key of several keys is split off too', () => {
    a.title = 'Run (Space / Shift+Enter)'
    over(a)
    pinTooltip(a)
    expect(tip()!.querySelector('span')!.textContent).toBe('Run')
    expect(tip()!.querySelector('kbd')!.textContent).toBe('Space / Shift+Enter')
    pinTooltip(undefined)
  })
})
