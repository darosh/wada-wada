import { expect, test } from 'vite-plus/test'
import { rangeOfParam, sliderRangeFor } from '../../src/slider-range.ts'

test('a parameter with a small range gives it, any other a scale that fits its value', () => {
  expect(sliderRangeFor({ value: 0, min: -1, max: 1 })).toEqual([-1, 1])
  expect(sliderRangeFor({ value: 1, min: -3.4e38, max: 3.4e38 })).toEqual([0, 2])
  expect(sliderRangeFor({ value: 220, min: -22050, max: 22050 })).toEqual([0, 500])
  expect(sliderRangeFor({ value: -5 })).toEqual([-10, 10])
})

test('a param of a patch that does not run has the range of the spec, if it is a small one', () => {
  expect(rangeOfParam('pan', undefined)).toEqual([-1, 1])
  expect(rangeOfParam('frequency', undefined)).toBeUndefined()
  expect(rangeOfParam('pan', { value: 0, min: -1, max: 1 })).toEqual([-1, 1])
})
