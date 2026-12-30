import { expect, test } from 'vite-plus/test'
import { FADE, fadeBlocks } from '../../src/capture.ts'

const RATE = 48000
const blocksOf = (frames: number, value: number) => {
  const blocks: Float32Array[] = []
  for (let left = frames; left > 0; left -= 2048)
    blocks.push(new Float32Array(Math.min(2048, left) * 2).fill(value))
  return blocks
}
const flat = (blocks: Float32Array[]) => blocks.flatMap((b) => [...b])

test('a take fades in and out and leaves the middle alone', () => {
  const blocks = blocksOf(48000, 1)
  fadeBlocks(blocks, RATE)
  const all = flat(blocks)
  const fade = Math.round(FADE * RATE)
  expect(all[0]).toBe(0)
  expect(all[1]).toBe(0)
  expect(all[all.length - 1]).toBe(0)
  expect(all[2 * fade]).toBe(1)
  expect(all[all.length - 2 * fade - 2]).toBe(1)
  // rising, and left and right alike
  expect(all[2 * (fade >> 1)]).toBeGreaterThan(0)
  expect(all[2 * (fade >> 1)]).toBeLessThan(1)
  expect(all[2 * (fade >> 1)]).toBe(all[2 * (fade >> 1) + 1])
})

test('a take shorter than the fades is not silenced, and an empty one is fine', () => {
  const short = blocksOf(100, 1)
  fadeBlocks(short, RATE)
  expect(Math.max(...flat(short))).toBeGreaterThan(0.9)
  expect(() => fadeBlocks([], RATE)).not.toThrow()
})
