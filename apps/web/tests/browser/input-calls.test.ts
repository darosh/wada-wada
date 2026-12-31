import { expect, test } from 'vite-plus/test'
import { inputsByCall } from '../../src/input-calls.ts'

test('without calls known, the devices go by the order of the nodes', () => {
  expect(inputsByCall(['a', 'b'], {}, { b: 'Mic B' })).toEqual(['', 'Mic B'])
  expect(inputsByCall(['a', 'b'], {}, {})).toEqual(['', ''])
})

test('a node gets the device at the call that made its stream, whatever the order of the nodes', () => {
  // the nodes are `a`, `b` in the graph, but `b` came from the first call
  expect(inputsByCall(['a', 'b'], { a: 1, b: 0 }, { a: 'Mic A', b: 'Mic B' })).toEqual([
    'Mic B',
    'Mic A',
  ])
})

test('a node with no call known yet takes the first call that no node has', () => {
  expect(inputsByCall(['a', 'b', 'c'], { b: 0 }, { a: 'A', b: 'B', c: 'C' })).toEqual([
    'B',
    'A',
    'C',
  ])
})

test('a call that has no node is left to the default', () => {
  expect(inputsByCall(['a'], { a: 2 }, { a: 'A' })).toEqual(['', '', 'A'])
})
