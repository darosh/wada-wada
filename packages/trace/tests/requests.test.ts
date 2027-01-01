import { expect, test } from 'vite-plus/test'
import { requestsOf } from '../src/index.ts'

const A = 'https://a.com/m.js'
const urls = (source: string) => requestsOf(source).map((r) => [r.url, r.role])

test.each([
  [`import x from '${A}'`, 'script'],
  [`import 'https://a.com/m.js'`, 'script'],
  [`export * from '${A}'`, 'script'],
  [`export { x } from '${A}'`, 'script'],
  [`const m = await import('${A}')`, 'script'],
  [`await ctx.audioWorklet.addModule('${A}')`, 'script'],
  [`new Worker('${A}')`, 'script'],
  [`await loadJig(ctx, '${A}')`, 'script'],
  [`await fetch('${A}')`, 'connect'],
  [`new EventSource('${A}')`, 'connect'],
  [`new Audio('${A}')`, 'media'],
  [`el.src = '${A}'`, 'media'],
])('%s is a request for a %s', (source, role) => {
  expect(urls(source)).toEqual([[A, role]])
})

test('a const string, or a template without expressions, is followed', () => {
  expect(urls(`const u = '${A}'; fetch(u)`)).toEqual([[A, 'connect']])
  expect(urls('fetch(`https://a.com/t.json`)')).toEqual([['https://a.com/t.json', 'connect']])
})

test('the place of the URL in the source is given', () => {
  const source = `import x from '${A}'`
  const [r] = requestsOf(source)
  expect(source.slice(r!.start, r!.end)).toBe(`'${A}'`)
})

test.each([
  ['a computed URL', `fetch(base + 'x.json')`],
  ['a relative URL', `fetch('./x.json'); import('./m.js')`],
  ['a URL in a comment', `// see ${A}\nconst a = 1`],
  ['a URL in a text', `console.log('${A}')`],
  ['a let that changes', `let u = '${A}'; u = 'x'; fetch(u)`],
  ['a non-http scheme', `new WebSocket('wss://a.com/s'); fetch('data:text/plain,hi')`],
  ['invalid syntax', `import x from '${A}'; ((`],
])('%s is not a request', (_, source) => {
  expect(requestsOf(source)).toEqual([])
})

test('the same URL twice is two sites', () => {
  expect(requestsOf(`fetch('${A}'); fetch('${A}')`)).toHaveLength(2)
})

test('the WAM example asks for the SDK once', () => {
  const source = `import { WebAudioModule } from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'\nconst ctx = new AudioContext()`
  expect(urls(source)).toEqual([
    ['https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js', 'script'],
  ])
})

test('the libraries of wada-wada are not requests: the sandbox puts its own copy in the place of their address', () => {
  const host = 'https://cdn.jsdelivr.net/npm/@wada-wada'
  const legacy = 'https://darosh.github.io/wada-wada'
  expect(
    urls(
      `import { play } from '${host}/runtime/index.min.js'\nimport { loadJig } from '${host}/plugins/index.min.js'\nimport r from '${legacy}/runtime.min.js'\nimport x from '${A}'`,
    ),
  ).toEqual([[A, 'script']])
  // what is not one of the files that it makes is
  expect(urls(`import x from '${host}/other/index.min.js'`)).toEqual([
    [`${host}/other/index.min.js`, 'script'],
  ])
})
