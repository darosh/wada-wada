import { expect, test } from 'vite-plus/test'
import { dpCompress, emit, greedyCompress, leaf, plainSeq, type Token } from '../src/index.ts'
import { expandMini, signature } from './support/oracle.ts'
import { rng } from './support/rng.ts'

const tokens = (spec: string) =>
  spec.split(' ').map((s) => {
    const [word, w] = s.split('@')
    return leaf(word!, w ? Number(w) : 1)
  })

test('four equal tokens are a replicate', () => {
  expect(dpCompress(tokens('a a a a')).str).toBe('a!4')
})

test('a block that repeats', () => {
  expect(dpCompress(tokens('a b a b a b')).str).toBe('[a b]*3@6')
})

test('a token with a length that repeats keeps its weight', () => {
  expect(dpCompress(tokens('a@2 a@2 a@2')).str).toBe('a*3@6')
})

test('repeats nest', () => {
  const block = 'a b c a b c a b c a b c x'
  const seq = dpCompress(tokens(`${block} ${block}`))
  expect(seq.str).toBe('[[a b c]*4@12 x]*2@26')
})

test('nothing to find leaves the tokens as they are', () => {
  expect(dpCompress(tokens('a b c')).str).toBe('a b c')
  expect(dpCompress([]).str).toBe('')
  expect(plainSeq(tokens('a b@2')).str).toBe('a b@2')
})

test('the weight of a sequence is the sum of its tokens', () => {
  expect(dpCompress(tokens('a@2 b a@2 b')).w).toBe(6)
  expect(greedyCompress(tokens('a@2 b a@2 b')).w).toBe(6)
})

test('a single token is reported as single, and `a!3` as a bare one', () => {
  // three steps, in one token that says it carries its weight, so nothing may add `@` to it
  expect(dpCompress(tokens('a a a')).single?.bare).toBe(true)
  expect(dpCompress(tokens('a b')).single).toBeNull()
  expect(dpCompress(tokens('a@3')).single).toEqual(leaf('a', 3))
  expect(emit(leaf('a', 3))).toBe('a@3')
})

function randomTokens(r: () => number): Token[] {
  const n = 2 + Math.floor(r() * 9)
  return Array.from({ length: n }, () => leaf('ab'[Math.floor(r() * 2)]!, 1 + Math.floor(r() * 2)))
}

test('exact is never longer than greedy', () => {
  const r = rng(1)
  for (let i = 0; i < 200; i++) {
    const t = randomTokens(r)
    expect(dpCompress(t).str.length).toBeLessThanOrEqual(greedyCompress(t).str.length)
  }
})

test('property: both searches mean what the plain tokens mean', () => {
  const r = rng(5)
  for (let i = 0; i < 500; i++) {
    const t = randomTokens(r)
    const plain = signature(expandMini(`[${plainSeq(t).str}]`, 1))
    expect(signature(expandMini(`[${dpCompress(t).str}]`, 1)), plainSeq(t).str).toBe(plain)
    expect(signature(expandMini(`[${greedyCompress(t).str}]`, 1)), plainSeq(t).str).toBe(plain)
  }
})
