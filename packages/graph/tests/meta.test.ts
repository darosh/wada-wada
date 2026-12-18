import { expect, test } from 'vite-plus/test'
import { applyChanges, readMeta, stripMeta, writeMeta, type Meta } from '../src/index.ts'

const code = 'const ctx = new AudioContext();\n'
const meta: Meta = {
  version: 2,
  nodes: { amp: { x: 1, y: 2 } },
  groups: { 'a */ b': { members: ['amp'] } },
}
const write = (document: string, value: Meta) => applyChanges(document, writeMeta(document, value))

test('a block is added at the end, read back, and replaced', () => {
  const written = write(code, meta)
  expect(written.startsWith(`${code}\n/* @wada\n`)).toBe(true)
  expect(written).toContain('    "amp": {"x":1,"y":2}')
  expect(readMeta(written).meta).toEqual(meta)
  expect(stripMeta(written)).toBe(`${code}\n`)
  const again = write(written, { ...meta, nodes: { amp: { x: 3, y: 4 } } })
  expect(readMeta(again).meta!.nodes).toEqual({ amp: { x: 3, y: 4 } })
  expect(again.match(/@wada/g)).toHaveLength(2)
})

test('a broken block is reported and not written over', () => {
  for (const block of [
    '/* @wada\nnot json\n*/\n',
    '/* @wada\n{"version":3}\n*/\n',
    '/* @wada\n{"version":2}\n*/\nmore();\n/* @wada debug\n{}\n*/\n',
    '/* @wada\n{"version":2,"cells":{"a":[1]}}\n*/\n',
    '/* @wada\n{"version":2,"cells":{"a":[1,2,3,4]}}\n*/\n',
    '/* @wada\n{"version":1,"nodes":{"a":1}}\n*/\n',
    '/* @wada\n{"version":1}\n*/\nmore();\n',
  ]) {
    const document = code + block
    expect(readMeta(document).meta, block).toBeUndefined()
    expect(readMeta(document).error, block).toBeTruthy()
    expect(() => writeMeta(document, meta), block).toThrow('@wada')
  }
})

test('without a block there is nothing to report', () => {
  expect(readMeta(code)).toEqual({ start: code.length })
})

test('debug positions get their own block, and stripping cuts both', () => {
  const written = write(code, {
    version: 2,
    nodes: { amp: { x: 1, y: 2 } },
    cells: { amp: [1, 0] },
  })
  expect(written.indexOf('/* @wada\n')).toBeLessThan(written.indexOf('/* @wada debug\n'))
  expect(written).toContain('    "amp": [1,0]')
  expect(readMeta(written).meta).toEqual({
    version: 2,
    cells: { amp: [1, 0] },
    nodes: { amp: { x: 1, y: 2 } },
  })
  expect(stripMeta(written)).toBe(`${code}\n`)
  expect(write(written, readMeta(written).meta!)).toBe(written)
})

test('a version 1 block moves its positions on the next write', () => {
  const old = `${code}\n/* @wada\n{"version":1,"nodes":{"amp":{"x":1,"y":2}}}\n*/\n`
  const next = write(old, readMeta(old).meta!)
  expect(next).toContain('/* @wada debug\n')
  expect(next.slice(0, next.indexOf('@wada debug'))).not.toContain('"nodes"')
})

test('a cell has a third number for a floor other than the first', () => {
  const document = write(code, { version: 2, cells: { a: [1, 2], b: [0, 0, -1] } })
  expect(readMeta(document).meta?.cells).toEqual({ a: [1, 2], b: [0, 0, -1] })
})
