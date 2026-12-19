import type { Problem } from '../src/index.ts'

/** A chain of `n` nodes. */
export const chain = (n: number): Problem => ({
  nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}` })),
  edges: Array.from({ length: n - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })),
})

/** Several chains that are not linked to each other. */
export const chains = (count: number, n: number): Problem => ({
  nodes: Array.from({ length: count * n }, (_, i) => ({ id: `c${Math.floor(i / n)}n${i % n}` })),
  edges: Array.from({ length: count * (n - 1) }, (_, i) => {
    const c = Math.floor(i / (n - 1))
    const k = i % (n - 1)
    return { from: `c${c}n${k}`, to: `c${c}n${k + 1}` }
  }),
})
