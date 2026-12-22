// The info panel and the pictures of the signal, for the selected node. Needs no examples.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'
import { reveal } from './menu.ts'
import { ZOOMED_SCOPE_HEIGHT } from '../../src/config.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const view = () =>
  (
    one('[data-view="3d"]') as HTMLElement & {
      view: {
        cells(): Record<string, unknown>
        locate(id: string): { x: number; y: number }
      }
    }
  ).view
const pointer = (type: string, { x, y }: { x: number; y: number }, buttons = 0) => {
  const canvas = one('[data-view="3d"] canvas')
  const box = canvas.getBoundingClientRect()
  canvas.dispatchEvent(
    new PointerEvent(type, {
      clientX: box.left + x,
      clientY: box.top + y,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons,
      bubbles: true,
    }),
  )
}
const menu = async (label: string) => {
  await reveal('View', 'Panels')
  await userEvent.click(one(`[data-menu-item="${label}"]`))
  await userEvent.keyboard('{Escape}')
}
const canvas = () => one('[data-scope="wave"] canvas') as HTMLCanvasElement
const kept = () => JSON.parse(localStorage.getItem('wada-wada:view') ?? '{}')

describe('info and scopes', () => {
  beforeAll(async () => {
    localStorage.clear()
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(() => expect(Object.keys(view().cells()).length).toBeGreaterThan(1), 20_000)
    // the camera comes to rest on the nodes: the tests aim at where they are
    await settled(() => Object.keys(view().cells()).map((id) => view().locate(id)))
  }, 60_000)

  test('a selected node has its wave, history, spectrum, stereometer and loudness, and no panel at first', async () => {
    const id = Object.keys(view().cells()).find((n) => n !== 'destination' && !n.includes(':'))!
    const at = view().locate(id)
    pointer('pointerdown', at, 1)
    pointer('pointerup', at)
    await vi.waitFor(() => one('[data-scope="wave"]'), 10_000)
    for (const part of ['wave', 'history', 'spectrum', 'stereo', 'loudness']) {
      const box = one(`[data-scope="${part}"]`).getBoundingClientRect()
      expect(box.width).toBeLessThanOrEqual(160.5)
      expect(one(`[data-scope="${part}"] canvas`).getBoundingClientRect().height).toBe(48)
    }
    // a square
    expect(one('[data-scope="stereo"]').getBoundingClientRect().width).toBe(48)
    expect(one('[data-scope="loudness"]').getBoundingClientRect().width).toBe(48)
    // clear of the buttons at the right, and in the middle of the view when it is wide enough
    const strip = one('[data-scopes]').getBoundingClientRect()
    const buttons = one('.buttons').getBoundingClientRect()
    expect(strip.right).toBeLessThanOrEqual(buttons.left)
    expect(strip.left).toBeGreaterThanOrEqual(0)
    if (innerWidth >= 1000) {
      expect(Math.abs((strip.left + strip.right) / 2 - innerWidth / 2)).toBeLessThan(1)
      expect(buttons.left - strip.right).toBeGreaterThanOrEqual(48)
    }
    expect(document.querySelector('[data-info]')).toBeNull()
    await page.screenshot({ path: '__screenshots__/strip.png' })
  }, 30_000)

  test('a click moves a scope to the middle, 96 px from the edges, and another click moves it back', async () => {
    const before = canvas().getBoundingClientRect()
    const same = canvas()
    await userEvent.click(canvas())
    await sleep(500)
    const open = canvas().getBoundingClientRect()
    // the same canvas, as wide as the room allows, in the middle of it
    expect(canvas()).toBe(same)
    expect(open.width / open.height).toBeCloseTo(before.width / before.height, 1)
    expect(open.left).toBeGreaterThanOrEqual(96 - 1)
    expect(open.right).toBeLessThanOrEqual(innerWidth - 96 + 1)
    expect(open.top).toBeGreaterThanOrEqual(96 - 1)
    expect(open.bottom).toBeLessThanOrEqual(innerHeight - 96 + 1)
    expect(Math.abs((open.left + open.right) / 2 - innerWidth / 2)).toBeLessThan(2)
    expect(Math.abs((open.top + open.bottom) / 2 - innerHeight / 2)).toBeLessThan(2)
    expect(open.height).toBeLessThanOrEqual(ZOOMED_SCOPE_HEIGHT + 0.5)
    // what it left behind looks as before, and brings it back
    const slot = one('[data-scope="wave"] .slot')
    expect(slot.getBoundingClientRect().height).toBe(48)
    expect(getComputedStyle(slot).borderTopWidth).toBe('1px')
    expect(getComputedStyle(slot).backgroundColor).toBe(getComputedStyle(canvas()).backgroundColor)
    await userEvent.click(slot)
    await sleep(500)
    expect(document.querySelector('[data-scope="wave"] .slot')).toBeNull()
    expect(canvas().getBoundingClientRect().height).toBe(48)
    await userEvent.click(canvas())
    await sleep(500)
    expect(getComputedStyle(canvas()).borderTopLeftRadius).toBe('16px')
    expect(getComputedStyle(canvas()).borderTopWidth).toBe('1px')
    await userEvent.click(canvas())
    await sleep(500)
    const after = canvas().getBoundingClientRect()
    expect(after.left).toBeCloseTo(before.left, 0)
    expect(after.width).toBeCloseTo(before.width, 0)
    expect(after.height).toBe(48)
  }, 30_000)

  test('the switches of the menu are kept, and the info panel tells the facts', async () => {
    // the frame rate is off until chosen
    expect(kept()).toMatchObject({ fps: false })
    await menu('Show FPS')
    expect(kept()).toMatchObject({ fps: true })
    await menu('Show FPS')
    await menu('Show wave')
    expect(document.querySelector('[data-scope="wave"]')).toBeNull()
    expect(document.querySelector('[data-scope="history"]')).not.toBeNull()
    await menu('Show info')
    const info = one('[data-info]')
    expect(info.textContent).toContain('type')
    expect(info.textContent).toContain('created')
    expect(kept()).toMatchObject({
      info: true,
      wave: false,
      history: true,
      spectrum: true,
      stereo: true,
      loudness: true,
    })
    await page.screenshot({ path: '__screenshots__/info.png' })
  }, 30_000)
})
