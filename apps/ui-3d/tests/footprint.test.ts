import { expect, test } from 'vite-plus/test'
import { cellsOf, centerOf, nearestShift, widthOf } from '../src/footprint.ts'

test('a keyboard takes two cells in a row, and is centred between them', () => {
  expect([widthOf('Keyboard'), widthOf('GainNode')]).toEqual([2, 1])
  expect(cellsOf({ q: 2, r: -1 }, 2)).toEqual([
    { q: 2, r: -1 },
    { q: 3, r: -1 },
  ])
  expect(centerOf({ q: 0, r: 0 }, 2)).toEqual({ x: Math.sqrt(3) / 2, y: 0 })
  expect(centerOf({ q: 1, r: 0 }, 1)).toEqual({ x: Math.sqrt(3), y: 0 })
})

test('a group is shifted as a whole to the closest place where all of it is free', () => {
  const members = [
    { anchor: { q: 0, r: 0 }, width: 1 },
    { anchor: { q: 1, r: 0 }, width: 2 },
  ]
  // free: the wanted shift
  expect(nearestShift(members, { q: 0, r: 3 }, new Set())).toEqual({ q: 0, r: 3 })
  // the second member would land on 4,0 and 5,0: the shift goes elsewhere
  const taken = new Set(['4,0'])
  const shift = nearestShift(members, { q: 3, r: 0 }, taken)
  expect(shift).not.toEqual({ q: 3, r: 0 })
  for (const { anchor, width } of members)
    for (const h of cellsOf({ q: anchor.q + shift.q, r: anchor.r + shift.r }, width))
      expect(taken.has(`${h.q},${h.r}`)).toBe(false)
})
