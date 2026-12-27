// The M and S buttons of the bottom row, and their keys.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'
import { loadExample, reveal } from './menu.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const pressed = (action: string) => one(`[data-action="${action}"]`).getAttribute('aria-pressed')
const usable = (action: string) => !(one(`[data-action="${action}"]`) as HTMLButtonElement).disabled
const loaded = () =>
  vi.waitFor(() => expect(document.querySelector('[data-note="loading"]')).toBeNull(), 12_000)

/** Clicks a node of the 3D view. */
async function clickNode(node: string, shiftKey = false) {
  const view = (one('[data-view="3d"]') as any).view
  const canvas = one('[data-view="3d"] canvas')
  const { left, top } = canvas.getBoundingClientRect()
  const at = view.locate(node) as { x: number; y: number }
  for (const type of ['pointerdown', 'pointerup'])
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: left + at.x,
        clientY: top + at.y,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
        shiftKey,
      }),
    )
  // the view takes the click in a frame of its own, and a busy machine is late with it; then
  // the buttons are at rest when the selection has been drawn into them
  for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done))
  await settled(() =>
    [...document.querySelectorAll('[data-action]')].map(
      (e) => `${e.getAttribute('aria-pressed')}${(e as HTMLButtonElement).disabled}`,
    ),
  )
}

beforeAll(async () => {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(() => one('canvas'), 10_000)
  await loadExample('test/modulation-loop')
  await loaded()
}, 40_000)

test('mute and solo are kept over play and stop, and forgotten with another file', async () => {
  // nothing selected: M is for all of the nodes, and there is no solo to clear
  expect([pressed('mute'), usable('solo')]).toEqual(['false', false])
  await userEvent.keyboard('m')
  expect(pressed('mute')).toBe('true')
  await userEvent.keyboard('m')
  expect(pressed('mute')).toBe('false')

  await clickNode('filter')
  await userEvent.click(one('[data-action="mute"]'))
  await userEvent.click(one('[data-action="solo"]'))
  expect([pressed('mute'), pressed('solo')]).toEqual(['true', 'true'])
  // with nothing selected a solo is only part of all, and the button clears it
  await clickNode('filter', true)
  expect(pressed('solo')).toBe('mixed')
  await clickNode('filter')
  await userEvent.click(one('[data-action="run"]'))
  await new Promise((resolve) => setTimeout(resolve, 1000))
  await userEvent.click(one('[data-action="stop"]'))
  expect([pressed('mute'), pressed('solo')]).toEqual(['true', 'true'])

  // some of the nodes: partly, and a press mutes all
  await loadExample('test/seq-two-patterns')
  await loaded()
  await loadExample('test/modulation-loop')
  await loaded()
  expect([pressed('mute'), usable('solo')]).toEqual(['false', false])
  await clickNode('filter')
  await userEvent.keyboard('m')
  // a solo takes the place of the others, unless the menu says to add it
  const soloOf = async (node: string) => {
    await clickNode(node)
    return pressed('solo')
  }
  await clickNode('filter')
  await userEvent.keyboard('s')
  await clickNode('subGain')
  await userEvent.keyboard('s')
  expect([await soloOf('subGain'), await soloOf('filter')]).toEqual(['true', 'false'])
  await reveal('Run')
  const item = () => one('[data-menu-item="Exclusive solo"]')
  expect(item().getAttribute('aria-checked')).toBe('true')
  await userEvent.click(item())
  await userEvent.click(one('[data-action="menu"]'))
  await clickNode('filter')
  await userEvent.keyboard('s')
  expect([await soloOf('subGain'), await soloOf('filter')]).toEqual(['true', 'true'])
  // as it was: the other test files share the storage of the browser
  await reveal('Run')
  await userEvent.click(item())
  await userEvent.click(one('[data-action="menu"]'))

  await clickNode('subGain', true)
  expect(pressed('mute')).toBe('mixed')
  await userEvent.keyboard('m')
  expect(pressed('mute')).toBe('true')
}, 60_000)
