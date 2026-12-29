import { expect, test } from 'vite-plus/test'
import { kinds } from '../../../ui-3d/src/nodes/index.ts'
import { iconsOf, NAMED, TEXTS, tableOf } from '../../scripts/icons-lib.ts'

test('every type of the view has an icon, with the types that it has no picture for', () => {
  const icons = iconsOf()
  const types = [
    ...Object.keys(kinds).filter((type) => !TEXTS.has(type)),
    'Wam',
    'Jig',
    'Composite',
  ]
  for (const type of types) expect(icons.get(type), type).toContain('<path')
  expect(types.length).toBeGreaterThan(25)
  for (const type of NAMED) expect(icons.get(type), type).toContain('<text')
  expect(icons.get('ScriptProcessorNode')).toContain('SCRPT')
})

test('every icon has its plate and outline, and a wide node is a pill', () => {
  const icons = iconsOf()
  for (const [type, svg] of icons) expect(svg.match(/<rect/g), type).toHaveLength(2)
  expect(icons.get('GainNode')).toContain('viewBox="-1 -1 2 2"')
  for (const type of ['Keyboard', 'Slider']) {
    const [, x, width] = /viewBox="(\S+) -1 (\S+) 2"/.exec(icons.get(type)!)!
    expect(Number(x), type).toBeLessThan(-2)
    expect(Number(width), type).toBeGreaterThan(4)
  }
})

test('Wam and Jig are icons of their own', () => {
  const icons = iconsOf()
  expect(icons.has('Wam')).toBe(true)
  expect(icons.has('Jig')).toBe(true)
  expect(icons.get('Wam')).not.toBe(icons.get('Jig'))
})

test('an override changes the icon of its type only', () => {
  const plain = iconsOf({})
  const lower = iconsOf({ GainNode: { gain: 0.1 } })
  expect(lower.get('GainNode')).not.toBe(plain.get('GainNode'))
  expect(lower.get('DelayNode')).toBe(plain.get('DelayNode'))
})

test('an override for what is no type is an error that names it', () => {
  expect(() => iconsOf({ GainNod: {} })).toThrow('GainNod')
})

test('the same icons every time', () => {
  expect([...iconsOf()]).toEqual([...iconsOf()])
})

test('the table has six to a row, and fills the last row', () => {
  const rows = tableOf(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
    .split('\n')
    .filter((l) => l.startsWith('|'))
  expect(rows).toHaveLength(4)
  for (const row of rows) expect(row.split('|')).toHaveLength(6 + 2)
  expect(rows[2]).toContain('A.svg')
})
