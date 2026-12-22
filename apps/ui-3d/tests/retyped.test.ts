import type { GraphNode } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { retyped } from '../src/scene-values.ts'

const node = (id: string, type: string) => ({ id, type }) as GraphNode

test('an id that comes back as another type through a graph that lacks it is retyped', () => {
  const types = new Map<string, string>()
  expect(retyped(types, [node('n1', 'Gain')])).toEqual([])
  expect(retyped(types, [])).toEqual([])
  expect(retyped(types, [node('n1', 'Analyser')])).toEqual(['n1'])
})

test('an id that comes back as the same type is kept', () => {
  const types = new Map<string, string>()
  retyped(types, [node('n1', 'Gain')])
  retyped(types, [])
  expect(retyped(types, [node('n1', 'Gain')])).toEqual([])
})
