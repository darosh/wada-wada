/// <reference types="vite-plus/client" />
import { expect, test } from 'vite-plus/test'
import * as config from '../src/config.ts'

// no lint rule finds an unused export, and a setting is a property of one
const sources = Object.values(
  import.meta.glob<string>(['../src/**/*.ts', '!../src/config.ts'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).join('\n')

test('every setting is used', () => {
  const unused = Object.entries(config).flatMap(([group, values]) =>
    Object.keys(values)
      .filter((key) => !new RegExp(`\\b${group}\\.${key}\\b`).test(sources))
      .map((key) => `${group}.${key}`),
  )
  expect(unused).toEqual([])
})
