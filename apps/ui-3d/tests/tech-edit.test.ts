import { expect, test } from 'vite-plus/test'
import { dragged } from '../src/tech/edit.ts'

test('a drag to the right raises the value in the steps of its scale, to the left lowers it', () => {
  const up = dragged({ value: 1 }, 24)
  expect(up).toBeGreaterThan(1)
  expect(dragged({ value: 1 }, -24)).toBeLessThan(1)
  expect(dragged({ value: 1 }, 0)).toBe(1)
  // a big value moves in bigger steps than a small one
  expect(dragged({ value: 1000 }, 24) - 1000).toBeGreaterThan(up - 1)
})

test('limits hold', () => {
  expect(dragged({ value: 0.5, min: 0, max: 1 }, 1e5)).toBe(1)
  expect(dragged({ value: 0.5, min: 0, max: 1 }, -1e5)).toBe(0)
})

test('the value has few digits, so that the code stays readable', () => {
  expect(String(dragged({ value: 0.123456 }, 7)).length).toBeLessThanOrEqual(6)
})
