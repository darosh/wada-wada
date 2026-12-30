// A FLAC encoder for a take: 24 bits, two channels, fixed predictors and Rice codes. Chrome has no
// FLAC encoder in WebCodecs, and a lossless file is what a recording of audio is kept as.
// The format: https://xiph.org/flac/format.html

const BLOCK = 4096
const MAX = 8388607
const MIN = -8388608

/** Bits, most significant first. */
class Bits {
  bytes: number[] = []
  #byte = 0
  #count = 0
  write(value: number, bits: number) {
    // in pieces, as the bit operators of a number are 32 bits
    while (bits > 0) {
      const take = Math.min(bits, 16)
      bits -= take
      const piece = Math.floor(value / 2 ** bits) % 2 ** take
      this.#put(piece, take)
    }
  }
  #put(piece: number, bits: number) {
    for (let i = bits - 1; i >= 0; i--) {
      this.#byte = (this.#byte << 1) | ((piece >> i) & 1)
      if (++this.#count === 8) {
        this.bytes.push(this.#byte)
        this.#byte = this.#count = 0
      }
    }
  }
  signed(value: number, bits: number) {
    this.write(value < 0 ? value + 2 ** bits : value, bits)
  }
  /** `count` zeros, then a one. */
  unary(count: number) {
    for (; count >= 16; count -= 16) this.#put(0, 16)
    this.#put(1, count + 1)
  }
  align() {
    while (this.#count) this.#put(0, 1)
  }
}

const crc8 = (bytes: readonly number[]) => {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff
  }
  return crc
}
const crc16 = (bytes: readonly number[]) => {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x8005) & 0xffff : (crc << 1) & 0xffff
  }
  return crc
}

/** The number of a frame, as UTF-8 writes a code point. */
function utf8(value: number) {
  if (value < 0x80) return [value]
  const out: number[] = []
  let rest = value
  let lead = 0x80
  let room = 0x3f
  while (rest > room) {
    out.unshift(0x80 | (rest & 0x3f))
    rest = Math.floor(rest / 64)
    lead = (lead >> 1) | 0x80
    room >>= 1
  }
  out.unshift(lead | rest)
  return out
}

const folded = (x: number) => (x >= 0 ? x * 2 : -x * 2 - 1)

/** The residual of a fixed predictor of this order, for the samples after the warm-up. */
function residual(samples: Int32Array, order: number) {
  const out = new Int32Array(samples.length - order)
  for (let i = order; i < samples.length; i++) {
    const s = samples
    out[i - order] =
      order === 0
        ? s[i]!
        : order === 1
          ? s[i]! - s[i - 1]!
          : order === 2
            ? s[i]! - 2 * s[i - 1]! + s[i - 2]!
            : order === 3
              ? s[i]! - 3 * s[i - 1]! + 3 * s[i - 2]! - s[i - 3]!
              : s[i]! - 4 * s[i - 1]! + 6 * s[i - 2]! - 4 * s[i - 3]! + s[i - 4]!
  }
  return out
}

interface Coding {
  bits: number
  order: number
  /** Rice parameter of each partition. */
  params: number[]
}

/** The cheapest Rice partitioning of a residual, or none when no parameter below 15 fits. */
function rice(values: Int32Array, predictor: number, size: number): Coding | undefined {
  let best: Coding | undefined
  for (let order = 0; order <= 4; order++) {
    const parts = 1 << order
    if (size % parts || size / parts <= predictor) break
    const params: number[] = []
    // the 4 bits of the order of the partitions
    let bits = 4
    let from = 0
    for (let p = 0; p < parts; p++) {
      const count = size / parts - (p === 0 ? predictor : 0)
      let sum = 0
      for (let i = from; i < from + count; i++) sum += folded(values[i]!)
      from += count
      const guess = Math.max(0, Math.floor(Math.log2(sum / Math.max(1, count) + 1)))
      let cheapest = Infinity
      let chosen = 0
      for (let k = Math.max(0, guess - 1); k <= Math.min(14, guess + 1); k++) {
        let cost = count * (k + 1)
        for (let i = from - count; i < from; i++) cost += Math.floor(folded(values[i]!) / 2 ** k)
        if (cost < cheapest) [cheapest, chosen] = [cost, k]
      }
      if (cheapest === Infinity) return undefined
      params.push(chosen)
      bits += 4 + cheapest
    }
    if (!best || bits < best.bits) best = { bits, order, params }
  }
  return best
}

function subframe(out: Bits, samples: Int32Array) {
  const size = samples.length
  const verbatim = 8 + 24 * size
  let best: { order: number; values: Int32Array; coding: Coding } | undefined
  let constant = size > 0
  for (let i = 1; i < size; i++) if (samples[i] !== samples[0]) constant = false
  if (constant) {
    out.write(0, 8)
    out.signed(samples[0]!, 24)
    return
  }
  for (let order = 0; order <= Math.min(4, size - 1); order++) {
    const values = residual(samples, order)
    const coding = rice(values, order, size)
    if (!coding) continue
    const bits = 8 + 24 * order + 2 + coding.bits
    if (bits < verbatim && (!best || bits < 8 + 24 * best.order + 2 + best.coding.bits))
      best = { order, values, coding }
  }
  if (!best) {
    out.write(0b00000010, 8)
    for (const sample of samples) out.signed(sample, 24)
    return
  }
  const { order, values, coding } = best
  out.write(0b00010000 | (order << 1), 8)
  for (let i = 0; i < order; i++) out.signed(samples[i]!, 24)
  out.write(0, 2)
  out.write(Math.log2(coding.params.length), 4)
  const parts = coding.params.length
  let at = 0
  for (let p = 0; p < parts; p++) {
    const k = coding.params[p]!
    out.write(k, 4)
    const count = size / parts - (p === 0 ? order : 0)
    for (let i = at; i < at + count; i++) {
      const u = folded(values[i]!)
      out.unary(Math.floor(u / 2 ** k))
      out.write(u % 2 ** k, k)
    }
    at += count
  }
}

function frame(number: number, left: Int32Array, right: Int32Array) {
  const size = left.length
  const header: number[] = [0xff, 0xf8]
  header.push(((size === BLOCK ? 12 : 7) << 4) | 0)
  // independent stereo, 24 bits
  header.push((1 << 4) | (6 << 1))
  header.push(...utf8(number))
  if (size !== BLOCK) header.push((size - 1) >> 8, (size - 1) & 0xff)
  header.push(crc8(header))
  const out = new Bits()
  out.bytes.push(...header)
  subframe(out, left)
  subframe(out, right)
  out.align()
  const check = crc16(out.bytes)
  out.bytes.push(check >> 8, check & 0xff)
  return out.bytes
}

const quantize = (x: number) => Math.max(MIN, Math.min(MAX, Math.round(x * MAX)))

/** A FLAC file of blocks of left and right frames alternating, at this rate. */
export function encodeFlac(blocks: readonly Float32Array[], rate: number): Blob {
  let frames = 0
  for (const block of blocks) frames += block.length / 2
  const left = new Int32Array(frames)
  const right = new Int32Array(frames)
  let at = 0
  for (const block of blocks)
    for (let i = 0; i < block.length; i += 2, at++) {
      left[at] = quantize(block[i]!)
      right[at] = quantize(block[i + 1]!)
    }
  const body: number[][] = []
  for (let from = 0, n = 0; from < frames; from += BLOCK, n++)
    body.push(frame(n, left.subarray(from, from + BLOCK), right.subarray(from, from + BLOCK)))
  const sizes = body.map((b) => b.length)
  const info = new Bits()
  // the last frame may be shorter, and is not counted: a take of one short frame has that size
  const size = Math.min(BLOCK, frames || BLOCK)
  info.write(size, 16)
  info.write(size, 16)
  info.write(sizes.length ? Math.min(...sizes) : 0, 24)
  info.write(sizes.length ? Math.max(...sizes) : 0, 24)
  info.write(rate, 20)
  info.write(1, 3)
  info.write(23, 5)
  info.write(frames, 36)
  // the MD5 of the samples is left as zeros: a decoder takes that as unknown
  for (let i = 0; i < 16; i++) info.write(0, 8)
  const marker = [0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34]
  return new Blob(
    [new Uint8Array([...marker, ...info.bytes]), ...body.map((b) => new Uint8Array(b))],
    {
      type: 'audio/flac',
    },
  )
}
