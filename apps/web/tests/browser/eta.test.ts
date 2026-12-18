import { expect, test } from 'vite-plus/test'
import { duration, eta } from '../../src/midi-import/eta.ts'

test('no guess while it is too early or nothing is done', () => {
  expect(eta(0, 10, 5000)).toBeUndefined()
  expect(eta(3, 10, 999)).toBeUndefined()
})

test('the time left follows the speed so far', () => {
  expect(eta(1, 4, 2000)).toBe(6000)
  expect(eta(5, 10, 2500)).toBe(2500)
})

test('nothing is left when all is done', () => {
  expect(eta(10, 10, 4000)).toBe(0)
})

test('durations are told for a person', () => {
  expect(duration(400)).toBe('1 s')
  expect(duration(4400)).toBe('4 s')
  expect(duration(65_000)).toBe('1 min 5 s')
})
