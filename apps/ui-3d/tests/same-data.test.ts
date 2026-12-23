import { expect, test } from 'vite-plus/test'
import { sameData } from '../src/same-data.ts'

test('data is the same when it holds the same', () => {
  expect(sameData({ a: 1, b: [1, 2, { c: 'x' }] }, { b: [1, 2, { c: 'x' }], a: 1 })).toBe(true)
  expect(sameData(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true)
  expect(sameData(Float32Array.of(1, 2), Float32Array.of(1, 2))).toBe(true)
  expect(sameData(Number.NaN, Number.NaN)).toBe(true)
  expect(sameData(undefined, undefined)).toBe(true)
})

test('data is not the same when something differs', () => {
  expect(sameData({ a: 1 }, { a: 2 })).toBe(false)
  expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(false)
  expect(sameData([1, 2], [1, 2, 3])).toBe(false)
  expect(sameData([1], { 0: 1 })).toBe(false)
  expect(sameData(new Set(['a']), new Set(['b']))).toBe(false)
  expect(sameData(Float32Array.of(1), Float32Array.of(2))).toBe(false)
  expect(sameData(null, {})).toBe(false)
  expect(sameData(1, '1')).toBe(false)
})
