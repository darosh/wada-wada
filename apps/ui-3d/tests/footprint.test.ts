import { expect, test } from 'vite-plus/test'
import { cellsOf, centerOf, widthOf } from '../src/footprint.ts'

test('a keyboard takes two cells in a row, and is centred between them', () => {
  expect([widthOf('Keyboard'), widthOf('GainNode')]).toEqual([2, 1])
  expect(cellsOf({ q: 2, r: -1 }, 2)).toEqual([
    { q: 2, r: -1 },
    { q: 3, r: -1 },
  ])
  expect(centerOf({ q: 0, r: 0 }, 2)).toEqual({ x: Math.sqrt(3) / 2, y: 0 })
  expect(centerOf({ q: 1, r: 0 }, 1)).toEqual({ x: Math.sqrt(3), y: 0 })
})
