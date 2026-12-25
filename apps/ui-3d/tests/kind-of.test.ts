import { expect, test } from 'vite-plus/test'
import { composite } from '../src/nodes/composite.ts'
import { editableOf, kindOf, kinds } from '../src/nodes/index.ts'

const WAM = { bases: ['AbuelaNode', 'WamNode', 'AudioWorkletNode'] }

test('a class that extends a worklet and made no nodes is drawn as a worklet', () => {
  expect(kindOf('AbuelaNode', WAM)).toBe(kinds.AudioWorkletNode)
  expect(editableOf('AbuelaNode')?.named).toBe(true)
})

test('one that made nodes is a composite, whatever it extends', () => {
  expect(kindOf('AbuelaNode', { ...WAM, members: ['a'] })).toBe(composite)
})

test('a class of another node, and one without a chain, are composites as before', () => {
  expect(kindOf('Tremolo', { bases: ['Tremolo', 'GainNode'] })).toBe(composite)
  expect(kindOf('AbuelaNode')).toBe(composite)
})

test('a class of the browser is not changed by what it is told', () => {
  expect(kindOf('GainNode', { bases: ['x', 'AudioWorkletNode'] })).toBe(kinds.GainNode)
  expect(kindOf('Instrument')).toBeUndefined()
})
