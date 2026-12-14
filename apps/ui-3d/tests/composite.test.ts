import type { NodeLive } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { MEMBERS, composite } from '../src/nodes/composite.ts'
import { editableOf, kindOf } from '../src/nodes/index.ts'

const live = (params: NodeLive['params']): NodeLive =>
  ({ created: 1, started: 0, ended: 0, params, settings: {} }) as NodeLive

test('a class of the code shows as a composite, and nothing else new does', () => {
  expect(kindOf('Tremolo')).toBe(composite)
  expect(editableOf('Tremolo')?.named).toBe(true)
  expect(kindOf('GainNode')).not.toBe(composite)
  expect(kindOf('Instrument')).toBeUndefined()
  expect(editableOf('Instrument')).toBeUndefined()
})

test('what it is made of is kept when its values are read again', () => {
  const first = composite.read(live({ rate: { value: 5, default: 5 } }), { [MEMBERS]: 7 })!
  expect(first[MEMBERS]).toBe(7)
  expect(first.rate).toBe(5)
  const next = composite.read(live({ rate: { value: 6, default: 5 } }), first)!
  expect(next[MEMBERS]).toBe(7)
})
