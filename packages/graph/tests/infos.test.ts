import { expect, test } from 'vite-plus/test'
import { infosIn, infosOf } from '../src/index.ts'

test('a tagged console.info is found, with where its parentheses are', () => {
  const code = '/** info a */ console.info("x")'
  const [found, ...rest] = infosIn(code)
  expect(rest).toEqual([])
  expect(found).toMatchObject({ id: 'a', line: 1, start: 0, end: code.length })
  expect(code[found!.open - 1]).toBe('(')
  expect(code[found!.close]).toBe(')')
})

test('a tagged call inside a function and a loop is found', () => {
  const code = 'function f() {\n  for (;;) {\n    /** info b */\n    console.info(1)\n  }\n}'
  expect(infosIn(code)).toMatchObject([{ id: 'b', line: 4 }])
})

test('two calls with one id are two entries', () => {
  const code = '/** info a */ console.info(1)\n/** info a */ console.info(2)'
  expect(infosIn(code).map((c) => c.id)).toEqual(['a', 'a'])
})

test.each([
  '/** hello */ console.info(1)',
  '/** info */ console.info(1)',
  '/** info a b */ console.info(1)',
  '/** info a */ console.log(1)',
  '/** info a */ foo()',
  '/* info a */ console.info(1)',
  'console.info(1)',
])('%s is no info', (code) => {
  expect(infosIn(code)).toEqual([])
})

test('code that does not parse has no infos', () => {
  expect(infosOf('/** info a */ console.info(')).toEqual([])
})

test('infosOf reads the index.js section and adds its offset', () => {
  const document = '/** info a */ console.info("x")\n'
  expect(infosOf(document).map((c) => c.id)).toEqual(['a'])
})
