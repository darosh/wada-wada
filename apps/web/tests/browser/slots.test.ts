// The numbered slots in which the edits are kept: what is stored, and when a slot is not worth its number.
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import {
  SLOT_LIMIT,
  isPristine,
  listSlots,
  moveLegacy,
  nextSlot,
  readSlot,
  removeSlot,
  slotHash,
  slotOfHash,
  writeSlot,
} from '../../src/slots.ts'

beforeEach(() => localStorage.clear())

describe('slot addresses', () => {
  test('tell a slot from an example', () => {
    expect(slotHash(3)).toBe('local-3')
    expect(slotOfHash('local-3')).toBe(3)
    expect(slotOfHash('local-12')).toBe(12)
    for (const other of ['formant', 'local-', 'local-0', 'local-01', 'local-x', 'xlocal-1'])
      expect(slotOfHash(other)).toBeUndefined()
  })
})

describe('slots in the storage', () => {
  test('keep what is written, and number the next one above all', () => {
    expect(nextSlot()).toBe(1)
    expect(writeSlot(1, { code: 'a', filename: 'a.js', origin: 'new' })).toBe(true)
    expect(writeSlot(4, { code: 'b', filename: 'b.js', origin: { example: 'formant' } })).toBe(true)
    expect(listSlots()).toEqual([1, 4])
    expect(readSlot(4)).toEqual({ code: 'b', filename: 'b.js', origin: { example: 'formant' } })
    expect(nextSlot()).toBe(5)
    removeSlot(4)
    expect(listSlots()).toEqual([1])
    expect(readSlot(4)).toBeUndefined()
  })

  test('are not confused by other keys, or by what is not a slot', () => {
    localStorage.setItem('wada-wada:view', '{}')
    localStorage.setItem('wada-wada:local:x', '{}')
    localStorage.setItem('wada-wada:local:2', 'not json')
    localStorage.setItem('wada-wada:local:3', JSON.stringify({ code: 1 }))
    expect(listSlots()).toEqual([2, 3])
    expect(readSlot(2)).toBeUndefined()
    expect(readSlot(3)).toBeUndefined()
  })

  test('take the script of the time before slots as the first one, once', () => {
    localStorage.setItem('wada-wada:script', JSON.stringify({ code: 'old', filename: 'o.js' }))
    expect(moveLegacy()).toBe(1)
    expect(readSlot(1)).toEqual({ code: 'old', filename: 'o.js', origin: 'file' })
    expect(localStorage.getItem('wada-wada:script')).toBeNull()
    expect(moveLegacy()).toBeUndefined()
    expect(listSlots()).toEqual([1])
  })

  test('say when the storage would not keep one', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    try {
      expect(writeSlot(1, { code: 'a', filename: 'a.js', origin: 'new' })).toBe(false)
    } finally {
      full.mockRestore()
    }
  })

  test('are more than the limit asks for, without a refusal', () => {
    for (let n = 1; n <= SLOT_LIMIT + 1; n++)
      expect(writeSlot(n, { code: `${n}`, filename: 'a.js', origin: 'new' })).toBe(true)
    expect(listSlots()).toHaveLength(SLOT_LIMIT + 1)
  })
})

const slot = (code: string, origin: Parameters<typeof isPristine>[0]['origin']) => ({
  code,
  filename: 'a.js',
  origin,
})

describe('a slot nothing was changed in', () => {
  const text = {
    example: (n: string) => (n === 'formant' ? 'formant code' : undefined),
    fresh: 'new code',
  }
  test('is not worth its number', () => {
    expect(isPristine(slot('formant code', { example: 'formant' }), text)).toBe(true)
    expect(isPristine(slot('new code', 'new'), text)).toBe(true)
  })

  test('is worth it once something differs, or when it was a file brought in', () => {
    expect(isPristine(slot('changed', { example: 'formant' }), text)).toBe(false)
    expect(isPristine(slot('changed', 'new'), text)).toBe(false)
    expect(isPristine(slot('new code', 'file'), text)).toBe(false)
    // an example that is gone cannot be compared
    expect(isPristine(slot('formant code', { example: 'gone' }), text)).toBe(false)
  })
})
