// The tooltip that stands in for the browser's own `title` one.
import { afterEach, beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { HIDE_DELAY, SHOW_DELAY, installTooltip } from '../../src/tooltip.ts'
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
})
