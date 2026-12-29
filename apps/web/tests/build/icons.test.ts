import { expect, test } from 'vite-plus/test'
import { kinds } from '../../../ui-3d/src/nodes/index.ts'
import { iconsOf, TEXTS, tableOf } from '../../scripts/icons-lib.ts'

test('every type of the view has an icon, and so do worklets, modules and composites', () => {
  const icons = iconsOf()
  for (const type of [...Object.keys(kinds).filter((type) => !TEXTS.has(type)), 'Wam', 'Composite'])
    expect(icons.get(type), type).toContain('<path')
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
