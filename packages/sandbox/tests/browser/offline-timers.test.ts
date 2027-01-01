import { expect, test } from 'vite-plus/test'
import { virtualTimers } from '../../src/frame-offline.ts'

test('runs in order of due time, then of creation', () => {
  const t = virtualTimers()
  const seen: string[] = []
  t.setTimeout(() => seen.push('c'), 20)
  t.setTimeout(() => seen.push('a'), 10)
  t.setTimeout(() => seen.push('b'), 10)
  expect(t.run(30)).toBe(3)
  expect(seen).toEqual(['a', 'b', 'c'])
})

test('an interval repeats every ms and stops when cleared inside its handler', () => {
  const t = virtualTimers()
  let n = 0
  const id = t.setInterval(() => {
    if (++n === 3) t.clear(id)
  }, 25)
  t.run(1000)
  expect(n).toBe(3)
  expect(t.size).toBe(0)
})

test('a timer set in a handler that is due now runs in the same run', () => {
  const t = virtualTimers()
  const seen: string[] = []
  t.setTimeout(() => {
    seen.push('outer')
    t.setTimeout(() => seen.push('inner'), 0)
  }, 5)
  t.run(5)
  expect(seen).toEqual(['outer', 'inner'])
})

test('next gives the earliest due and undefined when empty', () => {
  const t = virtualTimers()
  expect(t.next()).toBeUndefined()
  t.setTimeout(() => {}, 40)
  t.setTimeout(() => {}, 15)
  expect(t.next()).toBe(15)
})

test('a cleared timeout never runs', () => {
  const t = virtualTimers()
  let ran = false
  t.clear(t.setTimeout(() => (ran = true), 1))
  t.run(100)
  expect(ran).toBe(false)
})

test('ms of 0, missing or negative is due now, an interval of 0 repeats each ms', () => {
  const t = virtualTimers()
  const seen: number[] = []
  t.setTimeout(() => seen.push(1))
  t.setTimeout(() => seen.push(2), -5)
  t.run(0)
  expect(seen).toEqual([1, 2])
  let n = 0
  const id = t.setInterval(() => {
    if (++n === 4) t.clear(id)
  }, 0)
  t.run(10)
  expect(n).toBe(4)
})

test('the time passed to run is the time a handler sees through now()', () => {
  const t = virtualTimers()
  let at = -1
  t.setTimeout(() => (at = t.now()), 12)
  t.run(50)
  expect(at).toBe(12)
})
