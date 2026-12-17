import { expect, test } from 'vite-plus/test'
import { syntaxError } from '../src/index.ts'

test('code that parses has no syntax error', () => {
  expect(syntaxError('const a = 1;\n')).toBeUndefined()
})

test('code that does not parse says what is wrong and where', () => {
  expect(syntaxError('const x = (')).toMatch(/Unexpected token/)
  expect(syntaxError('const a = 1;\nconst x = (')).toContain('(2:')
})

test('only index.js is read, and the metadata block is not code', () => {
  expect(syntaxError('const a = 1;\n/// worklet.js\nthis is not (js')).toBeUndefined()
  expect(syntaxError('const a = 1;\n\n/* @wada {"nodes":{}} */\n')).toBeUndefined()
})
