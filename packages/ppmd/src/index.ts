import { Ppmd7 } from './model.ts'
import { RangeDecoder, RangeEncoder } from './range.ts'

export interface PpmdOptions {
  /** Longest context, 2 to 64. Both sides must agree. */
  order?: number
  /** Model memory in bytes. Both sides must agree: a full model restarts. */
  memSize?: number
  /** A text the model learns before it codes anything. Both sides must have the same one. */
  dictionary?: Uint8Array
  /** `decompress` refuses a stream that says it holds more bytes than this: a link is not to be trusted. */
  maxLength?: number
}

const ORDER = 13
const MEM_SIZE = 1 << 22
const MAX_LENGTH = 1 << 22

function model({ order = ORDER, memSize = MEM_SIZE, dictionary }: PpmdOptions) {
  const ppmd = new Ppmd7(order, memSize)
  if (dictionary) ppmd.prime(dictionary)
  return ppmd
}

/** The length as a varint, then the range coder's bytes. */
export function compress(data: Uint8Array, options: PpmdOptions = {}): Uint8Array {
  const ppmd = model(options)
  const rc = new RangeEncoder()
  for (let i = 0; i < data.length; i++) ppmd.encodeSymbol(rc, data[i])
  const body = rc.finish()
  const head: number[] = []
  for (let n = data.length; ; n = Math.floor(n / 128)) {
    head.push((n & 127) | (n >= 128 ? 128 : 0))
    if (n < 128) break
  }
  const out = new Uint8Array(head.length + body.length)
  out.set(head)
  out.set(body, head.length)
  return out
}

/**
 * Throws on a bad length or an impossible code. A stream that was cut short reads as zeros past its end, so it
 * can come back as something else without an error: the caller that cares keeps a checksum.
 */
export function decompress(packed: Uint8Array, options: PpmdOptions = {}): Uint8Array {
  let length = 0
  let pos = 0
  for (let shift = 1; ; shift *= 128) {
    if (pos >= packed.length || shift > 2 ** 35) throw new Error('PPMd: bad length')
    const b = packed[pos++]
    length += (b & 127) * shift
    if (b < 128) break
  }
  if (length > (options.maxLength ?? MAX_LENGTH)) throw new Error('PPMd: too long')
  const ppmd = model(options)
  const rc = new RangeDecoder(packed, pos)
  const out = new Uint8Array(length)
  for (let i = 0; i < length; i++) {
    const symbol = ppmd.decodeSymbol(rc)
    if (symbol < 0) throw new Error('PPMd: bad data')
    out[i] = symbol
  }
  return out
}
