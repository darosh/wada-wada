import { describe, expect, test } from 'vite-plus/test'
import { compress, decompress } from '../src/index.ts'
import { vectors } from './reference-vectors.ts'

const enc = new TextEncoder()

function lcg(seed: number) {
  let x = seed >>> 0
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32
}

describe('PPMd round trip', () => {
  test('text', () => {
    const data = enc.encode('newFile\nadd GainNode as $g\n# gain → 0,5 ♫\nrun\n'.repeat(20))
    const packed = compress(data)
    expect(packed.length).toBeLessThan(data.length / 8)
    expect(decompress(packed)).toEqual(data)
  })

  test('nothing, one byte, the same byte over and over', () => {
    for (const data of [
      new Uint8Array(0),
      Uint8Array.of(0),
      Uint8Array.of(255),
      new Uint8Array(5000).fill(65),
    ]) {
      expect(decompress(compress(data))).toEqual(data)
    }
  })

  test('noise comes back too, a little bigger', () => {
    const r = lcg(7)
    const data = Uint8Array.from({ length: 4000 }, () => Math.floor(r() * 256))
    expect(decompress(compress(data))).toEqual(data)
  })

  test('a model that fills up and restarts is still the same on both sides', () => {
    const r = lcg(3)
    const words = Array.from({ length: 400 }, () => Math.floor(r() * 1e9).toString(36))
    const data = enc.encode(
      Array.from({ length: 20000 }, () => words[Math.floor(r() * 400)]).join(' '),
    )
    const options = { memSize: 1 << 16, order: 6 }
    expect(decompress(compress(data, options), options)).toEqual(data)
  })

  test('a dictionary makes it smaller, and has to be the same to read it', () => {
    const dictionary = enc.encode(
      'const gain = new GainNode(ctx)\ngain.connect(ctx.destination)\n'.repeat(3),
    )
    const data = enc.encode('const gain = new GainNode(ctx)\ngain.gain.value = 0.5\n')
    const plain = compress(data)
    const primed = compress(data, { dictionary })
    expect(primed.length).toBeLessThan(plain.length * 0.6)
    expect(decompress(primed, { dictionary })).toEqual(data)
    expect(decompress(primed)).not.toEqual(data)
  })

  test('an order or a memory that the model cannot have is refused', () => {
    expect(() => compress(new Uint8Array(1), { order: 1 })).toThrow(RangeError)
    expect(() => compress(new Uint8Array(1), { order: 65 })).toThrow(RangeError)
    expect(() => compress(new Uint8Array(1), { memSize: 1000 })).toThrow(RangeError)
  })

  test('no length is refused', () => {
    expect(() => decompress(new Uint8Array(0))).toThrow()
    expect(() => decompress(Uint8Array.of(0x80, 0x80))).toThrow()
  })

  test('a length that is too much is refused before anything is made', () => {
    const huge = Uint8Array.of(0xff, 0xff, 0xff, 0x7f, 1, 2, 3) // 2^28 - 1 bytes, said by someone
    expect(() => decompress(huge)).toThrow('too long')
    expect(() => decompress(compress(new Uint8Array(100)), { maxLength: 50 })).toThrow('too long')
  })
})

// The C code's own streams: if they come out as the same bytes, the port has the same model as 7-Zip's.
const bytes = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16))

describe('PPMd7 as the C code has it', () => {
  for (const { name, order, memSize, data, stream } of vectors) {
    test(`${name}: reads its stream`, () => {
      expect(decompress(bytes(stream), { order, memSize })).toEqual(data)
    })

    test(`${name}: writes it, but for the last few bytes`, () => {
      const mine = compress(data, { order, memSize })
      const theirs = bytes(stream)
      const same = Math.min(mine.length, theirs.length) - 5 // the flush differs: it is the shortest that decodes
      expect(mine.subarray(0, same)).toEqual(theirs.subarray(0, same))
      expect(Math.abs(mine.length - theirs.length)).toBeLessThan(6)
    })
  }
})
