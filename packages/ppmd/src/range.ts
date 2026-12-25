// The 7z range coder PPMd7 is paired with, minus what a short text does not need:
// the zero byte it starts every stream with is not written, and the zeros it ends with are not either
// (the decoder reads zeros past the end).

import type { Sink, Source } from './model.ts'

const TOP = 1 << 24
const TWO32 = 2 ** 32

export class RangeEncoder implements Sink {
  private low = 0
  private range = 0xffffffff
  private cache = 0
  private cacheSize = 1
  private first = true
  private readonly out: number[] = []

  private shiftLow() {
    const lo32 = this.low >>> 0
    if (lo32 < 0xff000000 || this.low >= TWO32) {
      const carry = this.low >= TWO32 ? 1 : 0
      let temp = this.cache
      do {
        if (this.first) this.first = false // always 0, the decoder knows
        else this.out.push((temp + carry) & 255)
        temp = 0xff
      } while (--this.cacheSize !== 0)
      this.cache = lo32 >>> 24
    }
    this.cacheSize++
    this.low = (lo32 << 8) >>> 0
  }

  private normalize() {
    while (this.range < TOP) {
      this.range = (this.range << 8) >>> 0
      this.shiftLow()
    }
  }

  encode(start: number, size: number, total: number) {
    this.range = Math.floor(this.range / total)
    this.low += start * this.range
    this.range *= size
    this.normalize()
  }

  bit0(size0: number) {
    this.range = (this.range >>> 14) * size0
    this.normalize()
  }

  bit1(size0: number) {
    const bound = (this.range >>> 14) * size0
    this.low += bound
    this.range -= bound
    this.normalize()
  }

  finish(): Uint8Array {
    // any value in [low, low + range) will do: the one with the most zeros at the end
    this.low = Math.ceil(this.low / TOP) * TOP
    for (let i = 0; i < 5; i++) this.shiftLow()
    let n = this.out.length
    while (n > 0 && this.out[n - 1] === 0) n--
    return Uint8Array.from(this.out.slice(0, n))
  }
}

export class RangeDecoder implements Source {
  private range = 0xffffffff
  private code = 0
  private pos: number
  private readonly bytes: Uint8Array

  constructor(bytes: Uint8Array, start: number) {
    this.bytes = bytes
    this.pos = start
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.next()) >>> 0
  }

  private next() {
    return this.pos < this.bytes.length ? this.bytes[this.pos++] : (this.pos++, 0)
  }

  private normalize() {
    while (this.range < TOP) {
      this.code = ((this.code << 8) | this.next()) >>> 0
      this.range = (this.range << 8) >>> 0
    }
  }

  threshold(total: number) {
    this.range = Math.floor(this.range / total)
    return Math.floor(this.code / this.range)
  }

  decode(start: number, size: number) {
    this.code = (this.code - start * this.range) >>> 0
    this.range *= size
    this.normalize()
  }

  bit(size0: number) {
    const bound = (this.range >>> 14) * size0
    let bit: number
    if (this.code < bound) {
      bit = 0
      this.range = bound
    } else {
      bit = 1
      this.code -= bound
      this.range -= bound
    }
    this.normalize()
    return bit
  }
}
