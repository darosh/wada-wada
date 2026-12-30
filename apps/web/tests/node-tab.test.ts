import { expect, test } from 'vite-plus/test'
import { stepNode, tabStep } from '../src/node-tab.ts'

const ids = ['a', 'b', 'c']

test('Tab goes on through the nodes and leaves past the ends', () => {
  expect(stepNode(ids, 'a', 1)).toBe('b')
  expect(stepNode(ids, 'c', 1)).toBeUndefined()
  expect(stepNode(ids, 'b', -1)).toBe('a')
  expect(stepNode(ids, 'a', -1)).toBeUndefined()
})

test('without a selected node Tab starts at the first, and Shift+Tab at the last', () => {
  expect(stepNode(ids, undefined, 1)).toBe('a')
  expect(stepNode(ids, undefined, -1)).toBe('c')
  expect(stepNode(ids, 'gone', -1)).toBe('c')
  expect(stepNode([], undefined, 1)).toBeUndefined()
})

test('tabStep: Tab alone, with Shift going back', () => {
  const key = (init: KeyboardEventInit) => tabStep(new KeyboardEvent('keydown', init))
  expect(key({ key: 'Tab' })).toBe(1)
  expect(key({ key: 'Tab', shiftKey: true })).toBe(-1)
  expect(key({ key: 'Tab', altKey: true })).toBeUndefined()
  expect(key({ key: 'a' })).toBeUndefined()
})
