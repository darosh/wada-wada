import { expect, test } from 'vite-plus/test'
import { listens, parseMidi } from '../../src/midi.ts'

test('a note on has its velocity as a fraction of 127', () => {
  expect(parseMidi([0x90, 60, 127])).toEqual({ type: 'on', channel: 1, note: 60, velocity: 1 })
  expect(parseMidi([0x93, 64, 64])).toEqual({
    type: 'on',
    channel: 4,
    note: 64,
    velocity: 64 / 127,
  })
})

test('a note on with no velocity is a note off', () => {
  expect(parseMidi([0x90, 60, 0])).toEqual({ type: 'off', channel: 1, note: 60 })
  expect(parseMidi([0x8f, 60, 40])).toEqual({ type: 'off', channel: 16, note: 60 })
})

test('all notes off and all sound off end what sounds on their channel', () => {
  expect(parseMidi([0xb1, 123, 0])).toEqual({ type: 'silence', channel: 2 })
  expect(parseMidi([0xb0, 120, 0])).toEqual({ type: 'silence', channel: 1 })
})

test('other messages are ignored', () => {
  expect(parseMidi([0xb0, 1, 50])).toBeUndefined()
  expect(parseMidi([0xe0, 0, 64])).toBeUndefined()
  expect(parseMidi([0xf8])).toBeUndefined()
  expect(parseMidi([])).toBeUndefined()
  expect(parseMidi([60, 60, 60])).toBeUndefined()
})

test('0 listens to every channel, and a number to its own', () => {
  expect(listens(0, 9)).toBe(true)
  expect(listens(3, 3)).toBe(true)
  expect(listens(3, 4)).toBe(false)
})
