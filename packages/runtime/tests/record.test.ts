import { expect, test } from 'vite-plus/test'
import { fade } from '../src/record.ts'

/** Stereo blocks of `frames` frames at full level, in blocks of 4 frames. */
const level = (frames: number) =>
  Array.from({ length: Math.ceil(frames / 4) }, (_, b) =>
    new Float32Array(2 * Math.min(4, frames - b * 4)).fill(1),
  )
const left = (blocks: Float32Array[]) =>
  blocks.flatMap((b) => Array.from(b).filter((_, i) => i % 2 === 0))

test('no fade leaves the take as it was heard', () => {
  const blocks = level(10)
  fade(blocks, 10, 10, {})
  expect(left(blocks)).toEqual(Array(10).fill(1))
})

test('a fade in rises from silence, a fade out falls to it, both eased and across blocks', () => {
  const blocks = level(10)
  // 10 frames at 10 Hz: a second of fade is the whole take, so use 0.4 s: 4 frames at each end
  fade(blocks, 10, 10, { in: 0.4, out: 0.4 })
  const l = left(blocks)
  expect(l[0]).toBe(0)
  expect(l[9]).toBe(0)
  expect(l[4]).toBe(1)
  expect(l[5]).toBe(1)
  for (let i = 1; i < 4; i++) expect(l[i]!).toBeGreaterThan(l[i - 1]!)
  for (let i = 6; i < 10; i++) expect(l[i]!).toBeLessThan(l[i - 1]!)
  // both channels alike
  expect(blocks[0]![1]).toBe(blocks[0]![0])
})

test('a fade longer than the take is as long as the take', () => {
  const blocks = level(6)
  fade(blocks, 10, 6, { in: 5, out: 0 })
  const l = left(blocks)
  expect(l[0]).toBe(0)
  expect(l.at(-1)!).toBeLessThan(1)
  expect(l.every((v) => v >= 0 && v <= 1)).toBe(true)
})
