import { describe, expect, it } from 'vite-plus/test'
import { fitText } from '../src/fit.ts'

const width = (t: string) => t.length * 10

describe('fitText', () => {
  it('keeps text that fits', () => expect(fitText('abc', 30, width)).toBe('abc'))
  it('cuts the end with an ellipsis', () => expect(fitText('abcdef', 40, width)).toBe('abc…'))
  it('cuts the start with an ellipsis', () =>
    expect(fitText('playPiano / string1', 70, width, true)).toBe('…tring1'))
  it('is empty where not even the ellipsis fits', () => expect(fitText('abc', 5, width)).toBe(''))
})
