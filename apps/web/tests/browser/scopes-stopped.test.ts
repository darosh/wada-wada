// The pictures of the signal are for a patch that plays: a node selected after a stop has none,
// not the last ones for a moment.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const view = () =>
  (
    one('[data-view="3d"]') as HTMLElement & {
      view: { cells(): Record<string, unknown>; locate(id: string): { x: number; y: number } }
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
const select = (id: string) => {
  const at = view().locate(id)
  pointer('pointerdown', at, 1)
  pointer('pointerup', at)
}

describe('scopes of a patch that does not play', () => {
  beforeAll(async () => {
    localStorage.clear()
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  }, 60_000)

  test('none show for a node selected after a run was stopped', async () => {
    const ids = () =>
      Object.keys(view().cells()).filter((n) => n !== 'destination' && !n.includes(':'))
    await vi.waitFor(() => expect(ids().length).toBeGreaterThan(1), 20_000)
    await settled(() => ids().map((id) => view().locate(id)))
    const [a, b] = ids()
    // never run: nothing to show
    select(a!)
    await new Promise((r) => setTimeout(r, 300))
    expect(document.querySelector('[data-scopes]')).toBeNull()
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(() => one('[data-scopes]'), 20_000)
    await userEvent.click(one('[data-action="stop"]'))
    await vi.waitFor(() => one('[data-action="run"]'))
    select(b!)
    // it was held for 800 ms, from the last node
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 100))
      expect(document.querySelector('[data-scopes]')).toBeNull()
    }
  }, 90_000)
})
