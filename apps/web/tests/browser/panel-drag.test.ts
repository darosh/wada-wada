// The panels that float: where they start, that they are dragged, and where they are left.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import WidePanel from './WidePanel.svelte'
import { props } from './state.svelte.ts'
import HotkeysPanel from '../../src/HotkeysPanel.svelte'
import ImportCard from '../../src/midi-import/ImportCard.svelte'
import SecurityPanel from '../../src/SecurityPanel.svelte'
import { forgetPlaces } from '../../src/panel-places.svelte.ts'

const mounted: object[] = []
const show = (component: any, props: Record<string, unknown> = {}) => {
  const instance = mount(component, { target: document.body, props: { onclose() {}, ...props } })
  mounted.push(instance)
  flushSync()
  return instance
}
beforeEach(() => forgetPlaces())
afterEach(() => {
  for (const instance of mounted.splice(0)) void unmount(instance)
})

const panel = (name: string) => document.querySelector<HTMLElement>(`aside[aria-label="${name}"]`)!
const rect = (name: string) => panel(name).getBoundingClientRect()
const header = (name: string) => panel(name).querySelector('header')!

/** A drag of the header by a distance, as the pointer does it. */
function drag(name: string, dx: number, dy: number, target: Element = header(name)) {
  const { left, top } = header(name).getBoundingClientRect()
  const [x, y] = [left + 20, top + 10]
  const at = (type: string, px: number, py: number) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, clientX: px, clientY: py, button: 0, pointerId: 1 }),
    )
  at('pointerdown', x, y)
  at('pointermove', x + dx, y + dy)
  at('pointerup', x + dx, y + dy)
  flushSync()
}

test('a panel starts at the top, in the middle', () => {
  show(HotkeysPanel)
  const r = rect('Hotkeys')
  expect(r.top).toBeCloseTo(12, 0)
  expect(r.left + r.width / 2).toBeCloseTo(window.innerWidth / 2, 0)
})

test('a panel that opens while another is open starts apart from it', () => {
  show(HotkeysPanel)
  show(SecurityPanel)
  expect(rect('Security policy').left - rect('Hotkeys').left).toBeCloseTo(28, 0)
  expect(rect('Security policy').top - rect('Hotkeys').top).toBeCloseTo(28, 0)
})

test('the header drags the panel, and a button of it does not', () => {
  show(HotkeysPanel)
  const before = rect('Hotkeys')
  drag('Hotkeys', 100, 50)
  expect(rect('Hotkeys').left - before.left).toBeCloseTo(100, 0)
  expect(rect('Hotkeys').top - before.top).toBeCloseTo(50, 0)
  const now = rect('Hotkeys')
  drag('Hotkeys', 40, 40, panel('Hotkeys').querySelector('button')!)
  expect(rect('Hotkeys').left).toBeCloseTo(now.left, 0)
})

test('it is never taken out of the screen', () => {
  show(HotkeysPanel)
  drag('Hotkeys', -9000, -9000)
  expect(rect('Hotkeys').top).toBeGreaterThanOrEqual(0)
  expect(rect('Hotkeys').right).toBeGreaterThanOrEqual(48)
  drag('Hotkeys', 99999, 99999)
  expect(rect('Hotkeys').left).toBeLessThanOrEqual(window.innerWidth - 48)
  expect(rect('Hotkeys').top).toBeLessThanOrEqual(window.innerHeight - 48)
})

test('with an id it is where it was left, and a double click on the header brings it home', () => {
  const first = show(HotkeysPanel, { id: 'hotkeys' })
  const home = rect('Hotkeys')
  drag('Hotkeys', 60, 30)
  void unmount(first)
  mounted.length = 0
  show(HotkeysPanel, { id: 'hotkeys' })
  expect(rect('Hotkeys').left - home.left).toBeCloseTo(60, 0)
  header('Hotkeys').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  flushSync()
  expect(rect('Hotkeys').left).toBeCloseTo(home.left, 0)
})

test('the import card is a panel: it starts at the top right and is dragged', () => {
  show(ImportCard, {
    state: {
      file: { name: 'song.mid', size: 4096 },
      stages: { read: { done: 0, total: 1, from: 0, ms: 0 } },
      current: 'read',
    },
    accent: '#f0f',
    oncancel() {},
  })
  const r = rect('song.mid')
  expect(r.right).toBeCloseTo(window.innerWidth - 12, 0)
  expect(r.top).toBeCloseTo(12, 0)
  expect(document.querySelector('[data-import]')).toBe(panel('song.mid'))
  drag('song.mid', -80, 40)
  expect(rect('song.mid').right).toBeCloseTo(window.innerWidth - 12 - 80, 0)
})

test('a panel that grows is moved so that it stays on the screen', async () => {
  const state = props({ width: 300 })
  show(WidePanel, state)
  expect(rect('Wide').right).toBeLessThanOrEqual(window.innerWidth)
  state.width = window.innerWidth - 100
  flushSync()
  await vi.waitFor(() => expect(rect('Wide').right).toBeLessThanOrEqual(window.innerWidth - 11))
  expect(rect('Wide').left).toBeGreaterThanOrEqual(11)
})

// ---- what is above what

const layer = (name: string) => Number(panel(name).style.zIndex)
const press = (name: string) =>
  header(name).dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }),
  )

test('the panel that opened last is on top, and one that is pressed comes to the top', () => {
  show(HotkeysPanel)
  show(SecurityPanel)
  expect(layer('Security policy')).toBeGreaterThan(layer('Hotkeys'))
  press('Hotkeys')
  flushSync()
  expect(layer('Hotkeys')).toBeGreaterThan(layer('Security policy'))
  press('Security policy')
  flushSync()
  expect(layer('Security policy')).toBeGreaterThan(layer('Hotkeys'))
})

test('a layer is given up with the panel, and the ones left keep their order', () => {
  const first = show(HotkeysPanel)
  show(SecurityPanel)
  void unmount(first)
  mounted.splice(mounted.indexOf(first), 1)
  flushSync()
  expect(layer('Security policy')).toBe(11)
})

test('however many are open, all of them are below the menu', () => {
  for (let n = 0; n < 24; n++) show(HotkeysPanel)
  const layers = [...document.querySelectorAll<HTMLElement>('aside[aria-label="Hotkeys"]')].map(
    (a) => Number(a.style.zIndex),
  )
  expect(Math.max(...layers)).toBeLessThan(40)
  expect(Math.min(...layers)).toBeGreaterThanOrEqual(11)
})
