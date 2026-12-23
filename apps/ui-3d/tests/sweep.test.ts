import { expect, test } from 'vite-plus/test'
import { sweep } from '../src/tech/group.ts'

/** Grows or shrinks by looking at every cell of the square, as it was written first. */
function sweepNaive(grid: Uint8Array, { w, h }: { w: number; h: number }, r: number, keep: 0 | 1) {
  const pass = (
    from: Uint8Array,
    length: number,
    stride: number,
    lines: number,
    lineStride: number,
  ) => {
    const to = new Uint8Array(w * h)
    for (let l = 0; l < lines; l++)
      for (let i = 0; i < length; i++) {
        let hit = 0
        for (let k = Math.max(0, i - r); k <= Math.min(length - 1, i + r) && !hit; k++)
          hit = from[l * lineStride + k * stride] === keep ? 1 : 0
        to[l * lineStride + i * stride] = keep ? hit : 1 - hit
      }
    return to
  }
  return pass(pass(grid, w, 1, h, w), h, w, w, 1)
}

test('sweeping with a window of counts is the same as looking at every cell', () => {
  let seed = 7
  const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32
  for (const [w, h] of [
    [1, 1],
    [5, 3],
    [40, 25],
    [64, 64],
  ] as const)
    for (const r of [0, 1, 4, 10, 100])
      for (const keep of [0, 1] as const) {
        const grid = Uint8Array.from({ length: w * h }, () => (random() < 0.15 ? 1 : 0))
        expect([...sweep(grid, { w, h }, r, keep)]).toEqual([
          ...sweepNaive(grid, { w, h }, r, keep),
        ])
      }
})
