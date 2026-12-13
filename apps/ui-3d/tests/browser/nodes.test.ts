// What touches a filter needs Web Audio, so it is tested in the browser.
import { expect, test } from 'vite-plus/test'
import { editable } from '../../src/index.ts'
import { filter } from '../../src/nodes/filter.ts'
import { keyShapes } from '../../src/nodes/keyboard.ts'
import { themeOf } from '../../src/theme.ts'

const lowpass = { type: 'lowpass' as const, frequency: 200, Q: 1, gain: 0, detune: 0 }

test('what of a node can be edited', () => {
  expect(editable.BiquadFilterNode).toEqual({
    params: ['frequency', 'Q', 'gain', 'detune'],
    props: ['type'],
  })
})

test('a drag changes only what is not off', () => {
  const by = { x: 240, y: 0 }
  expect(filter.drag('picture', lowpass, by, new Set()).frequency).toBeGreaterThan(200)
  expect(filter.drag('picture', lowpass, by, new Set(['frequency']))).toEqual(lowpass)
})

test('a click takes the next type, and does nothing elsewhere', () => {
  expect(filter.click!('type', lowpass, new Set())).toEqual({ ...lowpass, type: 'highpass' })
  expect(filter.click!('type', lowpass, new Set(['type']))).toBe(lowpass)
  expect(filter.click!('Q', lowpass, new Set())).toBeUndefined()
})

test('what is on top of a filter and of a keyboard is on a higher layer', () => {
  const look = {
    theme: themeOf('neon'),
    palette: themeOf('neon').palette(''),
    off: new Set<string>(),
    chosen: true,
    time: 0,
  }
  const layers = new Map(filter.shapes(lowpass, look).map(({ key, layer }) => [key, layer]))
  expect(layers.get('curve')).toBeGreaterThan(layers.get('level')!)
  expect(layers.get('frequency')).toBeGreaterThan(layers.get('curve')!)
  expect(layers.get('Q value')).toBeGreaterThan(layers.get('Q track')!)
  expect(layers.get('Q end')).toBeGreaterThan(layers.get('Q value')!)
  const keys = keyShapes(3, look.theme, look.palette)
  const of = (name: string) => keys.filter((k) => k.key.startsWith(name)).map((k) => k.layer)
  expect(Math.min(...of('black'))).toBeGreaterThan(Math.max(...of('white')))
})

test('what a type of filter does not use', () => {
  expect(filter.unused!(lowpass)).toEqual(['gain'])
  expect(filter.unused!({ ...lowpass, type: 'lowshelf' })).toEqual(['Q'])
  expect(filter.unused!({ ...lowpass, type: 'peaking' })).toEqual([])
})

test('a value is stepped up and down by pixels', () => {
  expect(filter.step('frequency', lowpass, 240).frequency).toBe(20_000)
  expect(filter.step('Q', lowpass, 30).Q).toBeGreaterThan(1)
  expect(filter.step('type', lowpass, 30).type).toBe('highpass')
  expect(filter.step('type', lowpass, -30).type).toBe('allpass')
  expect(filter.step('type', lowpass, 20).type).toBe('lowpass')
})
