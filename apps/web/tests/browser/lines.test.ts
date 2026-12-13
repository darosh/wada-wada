import { expect, test } from 'vite-plus/test'
import { formatLines } from '../../src/lines.ts'

test('runs of three or more lines are shortened', () => {
  expect(formatLines([18, 4, 7, 8, 9, 10, 11, 12, 13])).toBe('line 4, 7-13, 18')
  expect(formatLines([4])).toBe('line 4')
  expect(formatLines([3, 4, 4, 9])).toBe('line 3, 4, 9')
  expect(formatLines([5, 6, 7])).toBe('line 5-7')
})
