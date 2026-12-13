import { expect, test } from 'vite-plus/test'
import { emptyGraph } from '../src/index.ts'

test('a new graph has no nodes or edges', () => {
  expect(emptyGraph()).toEqual({ nodes: [], edges: [] })
})
