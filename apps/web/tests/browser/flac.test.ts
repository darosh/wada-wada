import { expect, test } from 'vite-plus/test'
import { encodeFlac } from '../../src/flac.ts'

const RATE = 48000
/** Blocks of 2048 frames, left and right alternate, as the frame sends them. */
const blocksOf = (left: Float32Array, right: Float32Array) => {
  const blocks: Float32Array[] = []
  for (let at = 0; at < left.length; at += 2048) {
    const frames = Math.min(2048, left.length - at)
    const block = new Float32Array(frames * 2)
    for (let i = 0; i < frames; i++) {
      block[2 * i] = left[at + i]!
      block[2 * i + 1] = right[at + i]!
    }
    blocks.push(block)
  }
  return blocks
}
const quantized = (x: number) =>
  Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607))) / 8388608

async function decoded(blob: Blob) {
  const context = new AudioContext({ sampleRate: RATE })
  try {
    return await context.decodeAudioData(await blob.arrayBuffer())
  } finally {
    void context.close()
  }
}

test('a FLAC file decodes to what was encoded', async () => {
  // a sine, then silence, then full-scale noise: each takes another path of the encoder
  const length = 4096 * 2 + 3000
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  let seed = 1
  for (let i = 0; i < length; i++) {
    if (i < 4096) left[i] = right[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / RATE)
    else if (i >= 4096 * 2) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      left[i] = (seed / 2 ** 32) * 2 - 1
      right[i] = -left[i]!
    }
  }
  const blob = encodeFlac(blocksOf(left, right), RATE)
  expect(blob.type).toBe('audio/flac')
  const audio = await decoded(blob)
  expect(audio.length).toBe(length)
  expect(audio.sampleRate).toBe(RATE)
  const [a, b] = [audio.getChannelData(0), audio.getChannelData(1)]
  let worst = 0
  for (let i = 0; i < length; i++) {
    worst = Math.max(
      worst,
      Math.abs(a[i]! - quantized(left[i]!)),
      Math.abs(b[i]! - quantized(right[i]!)),
    )
  }
  expect(worst).toBeLessThan(1e-6)
})

test('a take of one block and an empty take are valid files', async () => {
  const one = new Float32Array(2048 * 2).fill(0.25)
  expect((await decoded(encodeFlac([one], RATE))).length).toBe(2048)
  const none = encodeFlac([], RATE)
  expect(new TextDecoder().decode((await none.arrayBuffer()).slice(0, 4))).toBe('fLaC')
})
