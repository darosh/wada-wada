import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vite-plus/test'
import * as config from '../../scripts/icons.config.ts'
import { kinds } from '../../../ui-3d/src/nodes/index.ts'
import {
  blockOf,
  hrefOf,
  iconsOf,
  isApi,
  lettersOf,
  MARKS,
  NAMED,
  replaced,
  slugOf,
  TEXTS,
  tableOf,
  typesOf,
} from '../../scripts/icons-lib.ts'

test('every type of the view has an icon, with the types that it has no picture for', () => {
  const icons = iconsOf()
  const types = [
    ...Object.keys(kinds).filter((type) => !TEXTS.includes(type)),
    'Wam',
    'Jig',
    'Composite',
  ]
  for (const type of types) expect(icons.get(type), type).toContain('<path')
  expect(types.length).toBeGreaterThan(25)
  for (const type of NAMED) expect(icons.get(type), type).toContain('<path')
  // letters are curves, whatever fonts the reader has
  for (const svg of icons.values()) expect(svg).not.toContain('<text')
})

test('every icon has its plate and outline, and a wide node is a pill', () => {
  const icons = iconsOf()
  // the oscillator has the backdrop of its wave as a third
  for (const [type, svg] of icons)
    expect(svg.match(/<rect/g), type).toHaveLength(
      TEXTS.includes(type) ? 1 : type === 'OscillatorNode' ? 3 : 2,
    )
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

test('a tip and an info are their names in a dashed outline, and have no plate', () => {
  const icons = iconsOf()
  for (const type of ['Tip', 'Info']) expect(icons.get(type)!.match(/<path/g), type).toHaveLength(1)
  // INFO is wider than TIP
  expect(lettersOf('INFO').length).toBeGreaterThan(lettersOf('TIP').length)
  for (const type of TEXTS) expect(icons.get(type), type).toContain('stroke-dasharray')
  // a background, not hollow
  for (const type of TEXTS) expect(icons.get(type), type).not.toContain('fill="none"')
})

test('the table is HTML with three to a row, and fills the last row', () => {
  const table = tableOf(['A', 'B', 'C', 'D', 'E'], '')
  expect(table.match(/<tr>/g)).toHaveLength(2)
  expect(table.match(/<td /g)).toHaveLength(6)
  expect(table).toContain('src="apps/web/assets/icons/A.svg"')
  // dark behind all of it, empty cells too
  expect(table.match(/bgcolor="#[0-9a-f]{6}"/g)).toHaveLength(1 + 6)
})

test('a type of the browser links to MDN, the others to their place in our documents', () => {
  expect(hrefOf('GainNode')).toBe('https://developer.mozilla.org/en-US/docs/Web/API/GainNode')
  expect(hrefOf('Tip', 'apps/web/assets/icons')).toBe('../../../../FILE_FORMAT.md#inline-tips')
  expect(hrefOf('Tip', '')).toBe('FILE_FORMAT.md#inline-tips')
  expect(hrefOf('Nothing')).toBeUndefined()
  const table = tableOf(['GainNode', 'Tip'], '')
  expect(table).toContain(
    '<a href="https://developer.mozilla.org/en-US/docs/Web/API/GainNode" title="GainNode">',
  )
  expect(table).toContain('<a href="FILE_FORMAT.md#inline-tips" title="Tip">Tip</a>')
  // only the title is the link, not the image
  expect(table).not.toMatch(/<a [^>]*><img/)
})

test('every type is linked, and every heading that a link names is there', () => {
  const root = fileURLToPath(new URL('../../../..', import.meta.url))
  for (const type of typesOf()) expect(isApi(type) || type in config.links, type).toBe(true)
  for (const [type, link] of Object.entries(config.links)) {
    const [file, hash] = link.split('#')
    const text = readFileSync(root + file, 'utf8')
    const slugs = text
      .split('\n')
      .filter((line) => /^#{1,6} /.test(line))
      .map((line) => slugOf(line.replace(/^#+ /, '')))
    expect(slugs, `${type}: ${link}`).toContain(hash)
  }
})

test('what is between the marks is replaced, and the rest is left', () => {
  const block = blockOf(['A'])
  const text = `before\n${MARKS.open}\nold\n${MARKS.close}\nafter\n`
  expect(replaced(text, block)).toBe(`before\n${block}\nafter\n`)
  expect(replaced(replaced(text, block)!, block)).toBe(replaced(text, block))
  expect(replaced('no marks', block)).toBeUndefined()
  expect(replaced(`${MARKS.open} and no end`, block)).toBeUndefined()
})
