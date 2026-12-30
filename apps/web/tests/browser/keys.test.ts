import { expect, test } from 'vite-plus/test'
import { keyAction } from '../../src/keys.ts'

const press = (key: string, code: string, shiftKey = false) =>
  keyAction(new KeyboardEvent('keydown', { key, code, shiftKey }), false)

test('a starts and ends the autopilot, unless it is a note or has Shift', () => {
  expect(press('a', 'KeyA')).toBe('autopilot')
  expect(press('A', 'KeyA', true)).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'a' }), true)).toBeUndefined()
  expect(
    keyAction(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }), false),
  ).toBeUndefined()
})

test('d swaps the views, unless it is a note or has Shift', () => {
  expect(press('d', 'KeyD')).toBe('technical')
  expect(press('D', 'KeyD', true)).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'd' }), true)).toBeUndefined()
})

test('w switches the wireframe, unless it is a note', () => {
  expect(press('w', 'KeyW')).toBe('wireframe')
  expect(press('W', 'KeyW')).toBe('wireframe')
  expect(keyAction(new KeyboardEvent('keydown', { key: 'w' }), true)).toBeUndefined()
})

test('g shows the grid, m mutes and s solos, unless they are notes', () => {
  expect(['g', 'm', 's'].map((k) => press(k, `Key${k.toUpperCase()}`))).toEqual([
    'grid',
    'mute',
    'solo',
  ])
  for (const key of ['g', 'm', 's'])
    expect(keyAction(new KeyboardEvent('keydown', { key }), true)).toBeUndefined()
})

test('brackets step through the examples, also with Alt, unless a keyboard is selected', () => {
  expect(press('[', 'BracketLeft')).toBe('previous')
  expect(press(']', 'BracketRight')).toBe('next')
  expect(keyAction(new KeyboardEvent('keydown', { key: '[', altKey: true }), false)).toBe(
    'previous',
  )
  for (const key of ['[', ']'])
    expect(keyAction(new KeyboardEvent('keydown', { key }), true)).toBeUndefined()
})

test('o shows the balls, and b bypasses, unless they are notes', () => {
  expect(press('o', 'KeyO')).toBe('balls')
  expect(press('b', 'KeyB')).toBe('bypass')
  for (const key of ['o', 'b'])
    expect(keyAction(new KeyboardEvent('keydown', { key }), true)).toBeUndefined()
})

test('Space runs and stops, also with a keyboard selected, but not while typing', () => {
  expect(press(' ', 'Space')).toBe('run')
  expect(keyAction(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }), true)).toBe('run')
  expect(press(' ', 'Space', true)).toBeUndefined()
  const textarea = document.body.appendChild(document.createElement('textarea'))
  let typed: ReturnType<typeof keyAction>
  textarea.addEventListener('keydown', (event) => (typed = keyAction(event, false)))
  textarea.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))
  expect(typed).toBeUndefined()
  textarea.remove()
})

const sign = (key: string) =>
  keyAction(new KeyboardEvent('keydown', { key, shiftKey: key === '+' }), false)

test('+ and - move the selection a floor', () => {
  expect(sign('+')).toBe('floorUp')
  expect(sign('=')).toBe('floorUp')
  expect(sign('-')).toBe('floorDown')
})

const arrow = (key: string, shiftKey: boolean, keyboard = false) =>
  keyAction(new KeyboardEvent('keydown', { key, shiftKey }), keyboard)

test('k does nothing, and Shift with the arrows tilts the camera, also when a keyboard is selected', () => {
  expect(press('k', 'KeyK')).toBeUndefined()
  expect(arrow('ArrowUp', true)).toBe('tiltUp')
  expect(arrow('ArrowDown', true, true)).toBe('tiltDown')
  expect(arrow('ArrowLeft', true)).toBeUndefined()
})

test('the arrows turn the camera and bring it closer, but not in a slider', () => {
  expect(arrow('ArrowLeft', false)).toBe('turnLeft')
  expect(arrow('ArrowRight', false, true)).toBe('turnRight')
  expect(arrow('ArrowUp', false)).toBe('dollyIn')
  expect(arrow('ArrowDown', false)).toBe('dollyOut')
  const slider = document.createElement('input')
  slider.type = 'range'
  document.body.append(slider)
  const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
  slider.dispatchEvent(event)
  expect(keyAction(event, false)).toBeUndefined()
  slider.remove()
})

const pan = (key: string, init: KeyboardEventInit) =>
  keyAction(new KeyboardEvent('keydown', { key, ...init }), false)

test('Mod and the arrows pan the camera, also when held, and Shift is not a pan', () => {
  expect(pan('ArrowLeft', { metaKey: true })).toBe('panLeft')
  expect(pan('ArrowRight', { ctrlKey: true, repeat: true })).toBe('panRight')
  expect(pan('ArrowUp', { metaKey: true })).toBe('panAway')
  expect(pan('ArrowDown', { metaKey: true })).toBe('panToward')
  expect(pan('ArrowUp', { metaKey: true, shiftKey: true })).toBeUndefined()
  expect(pan('ArrowUp', { metaKey: true, altKey: true })).toBeUndefined()
})

test('h turns the cells, unless it is a note', () => {
  expect(press('h', 'KeyH')).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'h' }), true)).toBeUndefined()
})

test('t takes the next theme, unless it is a note', () => {
  expect(press('t', 'KeyT')).toBe('theme')
  expect(keyAction(new KeyboardEvent('keydown', { key: 't' }), true)).toBeUndefined()
})

test('Escape is for the editor, and Delete for the selection, also when a keyboard is selected', () => {
  expect(press('Escape', 'Escape')).toBe('escape')
  expect(keyAction(new KeyboardEvent('keydown', { key: 'Escape' }), true)).toBe('escape')
  expect(press('k', 'KeyK')).toBeUndefined()
  expect(press('Delete', 'Delete')).toBe('remove')
  expect(keyAction(new KeyboardEvent('keydown', { key: 'Delete' }), true)).toBe('remove')
})

const key = (init: KeyboardEventInit, selected = false) =>
  keyAction(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', ...init }), selected)

test('Shift+Enter runs and stops, but not in the code or with other modifiers', () => {
  expect(key({ shiftKey: true })).toBe('run')
  expect(key({ shiftKey: true }, true)).toBe('run')
  expect(key({})).toBeUndefined()
  expect(key({ shiftKey: true, ctrlKey: true })).toBeUndefined()
  expect(key({ shiftKey: true, altKey: true })).toBeUndefined()
})

test('n shows the scenario panel, unless it is a note', () => {
  expect(press('n', 'KeyN')).toBe('scenario')
  expect(keyAction(new KeyboardEvent('keydown', { key: 'n' }), true)).toBeUndefined()
})

test('e saves the camera, Shift+E as a flight, and p takes a shot of a recording, unless they are notes or have Shift', () => {
  expect(press('e', 'KeyE')).toBe('camera')
  expect(press('E', 'KeyE', true)).toBe('cameraOver')
  expect(press('p', 'KeyP')).toBe('screenshot')
  expect(press('x', 'KeyX')).toBe('flowFx')
  expect(press('v', 'KeyV')).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'e' }), true)).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'p' }), true)).toBeUndefined()
  expect(keyAction(new KeyboardEvent('keydown', { key: 'x' }), true)).toBeUndefined()
})

test('? shows the hotkeys, with Shift as it is typed, also over a keyboard of the graph', () => {
  expect(press('?', 'Slash', true)).toBe('hotkeys')
  expect(keyAction(new KeyboardEvent('keydown', { key: '?', shiftKey: true }), true)).toBe(
    'hotkeys',
  )
})

test('r records the sound, and Shift+R the picture with it, unless it is a note', () => {
  expect(press('r', 'KeyR')).toBe('recordAudio')
  expect(press('R', 'KeyR', true)).toBe('recordVideo')
  expect(keyAction(new KeyboardEvent('keydown', { key: 'r' }), true)).toBeUndefined()
  expect(
    keyAction(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }), false),
  ).toBeUndefined()
})
