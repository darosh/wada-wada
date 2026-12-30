// The honeycomb menu: opened by the right button or Alt over the 3D view, a cell is chosen by
// letting go over it.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import HexMenu from '../../src/HexMenu.svelte'
import { HEX_MENU } from '../../src/hexmenu-config.ts'

const ALL = [
  'OscillatorNode',
  'ConstantSourceNode',
  'CompositeSource',
  'GainNode',
  'BiquadFilterNode',
  'DelayNode',
  'Tip',
  'AnalyserNode',
  'Keyboard',
]

let view: HTMLDivElement
let field: HTMLInputElement
let component: object | undefined

function setup(options: { types?: string[]; disabled?: boolean } = {}) {
  const calls = { pick: vi.fn(), open: vi.fn(), menu: vi.fn() }
  component = mount(HexMenu, {
    target: document.body,
    props: {
      types: options.types ?? ALL,
      disabled: options.disabled,
      onpick: calls.pick,
      onopen: calls.open,
      onmenu: calls.menu,
    },
  })
  return calls
}

const pointer = (type: string, target: Element, x: number, y: number, button = 0) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      clientX: x,
      clientY: y,
      button,
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  )
const key = (type: 'keydown' | 'keyup', name: string, target: Element = view) =>
  target.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }))

/** The middle of a cell of the open menu, by what it says. */
function cellCenter(label: string) {
  const cell = [...document.querySelectorAll('[data-hexmenu] g.cell')].find(
    (g) => g.querySelector('text')?.textContent === label,
  )
  if (!cell) throw new Error(`no cell ${label}`)
  const { x, y, width, height } = cell.querySelector('.base')!.getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2 }
}
const labels = () =>
  [...document.querySelectorAll('[data-hexmenu] g.cell text')].map((t) => t.textContent)

const group = () => document.querySelector('[data-hexmenu] > g')!.getAttribute('transform')
const ORIGIN = { x: 800, y: 500 }
const open = () => pointer('pointerdown', view, ORIGIN.x, ORIGIN.y, 2)

beforeEach(() => {
  view = document.createElement('div')
  view.dataset.view = '3d'
  view.style.cssText = 'position:fixed;inset:0'
  field = document.createElement('input')
  document.body.append(view, field)
})
afterEach(() => {
  if (component) void unmount(component)
  component = undefined
  view.remove()
  field.remove()
})

test('the right button over the view opens the menu where the pointer is', () => {
  const calls = setup()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
  open()
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).not.toBeNull()
  expect(calls.menu).toHaveBeenLastCalledWith(true)
  expect(calls.open).toHaveBeenCalledWith(ORIGIN.x, ORIGIN.y)
  expect(labels()).toEqual(expect.arrayContaining(['SRC', 'FX', 'INSTR', 'TIP', 'ANAL']))
})

test('letting go over a cell with a type adds it', () => {
  const calls = setup()
  open()
  flushSync()
  const tip = cellCenter('TIP')
  pointer('pointermove', view, tip.x, tip.y)
  flushSync()
  pointer('pointerup', view, tip.x, tip.y, 2)
  flushSync()
  expect(calls.pick).toHaveBeenCalledWith('Tip')
  expect(calls.menu).toHaveBeenLastCalledWith(false)
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('a folder opens when the pointer is over it, and its cells can be chosen', () => {
  const calls = setup()
  open()
  flushSync()
  expect(labels()).not.toContain('GAIN')
  const fx = cellCenter('FX')
  pointer('pointermove', view, fx.x, fx.y)
  flushSync()
  expect(labels()).toContain('GAIN')
  const gain = cellCenter('GAIN')
  pointer('pointermove', view, gain.x, gain.y)
  flushSync()
  pointer('pointerup', view, gain.x, gain.y, 2)
  flushSync()
  expect(calls.pick).toHaveBeenCalledWith('GainNode')
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('moving to a cell that is no folder closes the submenu', () => {
  setup()
  open()
  flushSync()
  const fx = cellCenter('FX')
  pointer('pointermove', view, fx.x, fx.y)
  flushSync()
  expect(labels()).toContain('GAIN')
  const tip = cellCenter('TIP')
  pointer('pointermove', view, tip.x, tip.y)
  flushSync()
  expect(labels()).not.toContain('GAIN')
})

test('letting go over nothing, or the middle, picks nothing', () => {
  const calls = setup()
  open()
  flushSync()
  pointer('pointermove', view, ORIGIN.x + 600, ORIGIN.y + 300)
  flushSync()
  pointer('pointerup', view, ORIGIN.x + 600, ORIGIN.y + 300, 2)
  flushSync()
  expect(calls.pick).not.toHaveBeenCalled()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('the other button, or a place off the view, does not open it', () => {
  setup()
  pointer('pointerdown', view, 10, 10, 0)
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
  pointer('pointerdown', field, 10, 10, 2)
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('it does not open when nothing can be added', () => {
  setup({ disabled: true })
  open()
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('what cannot be added is left out of the menu, and so are folders with none of it', () => {
  setup({ types: ['Tip'] })
  open()
  flushSync()
  expect(labels()).toEqual(expect.arrayContaining(['TIP']))
  expect(labels()).not.toContain('FX')
  expect(labels()).not.toContain('SRC')
})

test('Escape closes it without choosing, and clicks are not for the view while it is open', () => {
  const calls = setup()
  open()
  flushSync()
  const event = new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true })
  view.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  key('keydown', 'Escape')
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
  expect(calls.pick).not.toHaveBeenCalled()
})

test('the Alt key opens it at the last place of the pointer over the view, and ends it when up', () => {
  const calls = setup()
  // not over the view yet: Alt does nothing
  key('keydown', 'Alt')
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()

  pointer('pointermove', view, ORIGIN.x, ORIGIN.y)
  key('keydown', 'Alt')
  flushSync()
  expect(calls.open).toHaveBeenCalledWith(ORIGIN.x, ORIGIN.y)
  const tip = cellCenter('TIP')
  pointer('pointermove', view, tip.x, tip.y)
  flushSync()
  // letting go of the button that did not open it, or other keys, change nothing
  pointer('pointerup', view, tip.x, tip.y, 2)
  key('keyup', 'Shift')
  expect(calls.pick).not.toHaveBeenCalled()
  key('keyup', 'Alt')
  expect(calls.pick).toHaveBeenCalledWith('Tip')
})

test('Alt in a field is left to it, and a repeated Alt opens nothing twice', () => {
  const calls = setup()
  pointer('pointermove', view, ORIGIN.x, ORIGIN.y)
  key('keydown', 'Alt', field)
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
  key('keydown', 'Alt')
  key('keydown', 'Alt')
  expect(calls.open).toHaveBeenCalledOnce()
})

test('losing the focus or a cancelled pointer closes it', () => {
  const calls = setup()
  open()
  flushSync()
  window.dispatchEvent(new Event('blur'))
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
  expect(calls.menu).toHaveBeenLastCalledWith(false)
  open()
  flushSync()
  window.dispatchEvent(new Event('pointercancel'))
  flushSync()
  expect(document.querySelector('[data-hexmenu]')).toBeNull()
})

test('the browser menu is not shown over the view, nor while the menu is open', () => {
  setup()
  const over = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  view.dispatchEvent(over)
  expect(over.defaultPrevented).toBe(true)
  const off = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  field.dispatchEvent(off)
  expect(off.defaultPrevented).toBe(false)
  open()
  const during = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  field.dispatchEvent(during)
  expect(during.defaultPrevented).toBe(true)
})

test('a menu near the edge slides into the page as the pointer goes toward it', () => {
  setup()
  pointer('pointerdown', view, 20, 20, 2)
  flushSync()
  const before = group()
  pointer('pointermove', view, 0, 0)
  flushSync()
  pointer('pointermove', view, 300, 300)
  flushSync()
  expect(group()).not.toBe(before)
  expect(HEX_MENU.reveal.travel).toBeGreaterThan(0)
})

test('the arrows go to the cell in their way, into submenus, and Enter or Space chooses', () => {
  const calls = setup()
  open()
  flushSync()
  // from the middle, right has SRC and FX the same: the upper
  key('keydown', 'ArrowRight')
  flushSync()
  expect(labels()).toContain('OSC')
  key('keydown', 'ArrowRight')
  flushSync()
  key('keydown', 'Enter')
  flushSync()
  expect(calls.pick).toHaveBeenLastCalledWith('OscillatorNode')
  expect(document.querySelector('[data-hexmenu]')).toBeNull()

  open()
  flushSync()
  key('keydown', 'ArrowRight')
  key('keydown', 'ArrowDown')
  flushSync()
  expect(labels()).toContain('GAIN')
  key('keydown', 'ArrowRight')
  key('keydown', ' ')
  flushSync()
  expect(calls.pick).toHaveBeenLastCalledWith('GainNode')
})

test('the arrows stop at the edge of the menu, and Alt up chooses what they lit', () => {
  const calls = setup()
  key('keydown', 'Alt')
  pointer('pointermove', view, ORIGIN.x, ORIGIN.y)
  key('keyup', 'Alt')
  key('keydown', 'Alt')
  flushSync()
  key('keydown', 'ArrowUp')
  flushSync()
  key('keydown', 'ArrowUp')
  flushSync()
  key('keyup', 'Alt')
  flushSync()
  expect(calls.pick).toHaveBeenLastCalledWith('Tip')
})
