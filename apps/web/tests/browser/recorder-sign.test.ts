import { expect, test, vi } from 'vite-plus/test'
import { RecorderSign } from '../../src/recorder-sign.svelte.ts'

const live = (...open: string[][]) =>
  Object.fromEntries(open.map((names, i) => [`rec${i}`, { recorder: { open: names } }]))

test('the takes that are on are listed by recorder and name, and go when they end', () => {
  const sign = new RecorderSign()
  sign.update(live(['a'], ['a', 'b']))
  expect(sign.takes.map((t) => t.key)).toEqual(['rec0:a', 'rec1:a', 'rec1:b'])
  sign.update(live([], ['b']))
  expect(sign.takes.map((t) => t.key)).toEqual(['rec1:b'])
  sign.update({})
  expect(sign.takes).toEqual([])
  sign.destroy()
})

test('a take is counted in seconds from when it was first seen on', () => {
  vi.useFakeTimers()
  try {
    const sign = new RecorderSign()
    sign.update(live(['a']))
    expect(sign.takes[0]!.seconds).toBe(0)
    vi.advanceTimersByTime(3200)
    sign.update(live(['a']))
    expect(sign.takes[0]!.seconds).toBe(3)
    sign.destroy()
  } finally {
    vi.useRealTimers()
  }
})
