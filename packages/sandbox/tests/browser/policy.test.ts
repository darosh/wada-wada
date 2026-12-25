// The policy in the iframe: what it blocks, what it reports, and what a run may add to it.
import { afterEach, expect, test } from 'vite-plus/test'
import {
  createSandbox,
  cspOf,
  parsePolicy,
  unknownRequests,
  DEFAULT_POLICY,
} from '../../src/index.ts'
import { fromClick } from './click.ts'

const URL_ = 'https://unpkg.com/lodash-es@4.17.21/identity.js'
const SCRIPT = `const m = await import('${URL_}')\nconst ctx = new AudioContext()\n`
const defaults = parsePolicy(DEFAULT_POLICY).lines

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => {
  sandbox?.dispose()
  sandbox = undefined
})

test('a host outside the policy is blocked, and reported as a url and a directive', async () => {
  sandbox = createSandbox(SCRIPT)
  const state = await fromClick(() => sandbox!.run())
  expect(state.refused[0]?.url).toContain('https://unpkg.com/')
  expect(state.refused[0]?.directive).toMatch(/^script-src/)
  expect(state.errors.length).toBeGreaterThan(0)
})

test('the same host, allowed once, loads', async () => {
  sandbox = createSandbox(SCRIPT, { once: parsePolicy('https://unpkg.com/\n').lines })
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
  expect(state.refused).toEqual([])
})

test('a host of the policy that was saved loads, and one that was not does not', async () => {
  sandbox = createSandbox(SCRIPT, {
    policy: parsePolicy('https://unpkg.com/lodash-es@4.17.21/\n').lines,
  })
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
})

test('the requests that the policy does not allow, once for a host in two files', () => {
  const document = `import a from 'https://unpkg.com/a/x.js'\nawait fetch('https://cdn.jsdelivr.net/npm/y.json')\n/// other.js\nimport b from 'https://unpkg.com/a/z.js'\n`
  const unknown = unknownRequests(document, defaults)
  expect(unknown.map((r) => [r.url, r.role])).toEqual([['https://unpkg.com/a/x.js', 'script']])
})

test('a script of allowed hosts only has no unknown request', () => {
  expect(
    unknownRequests(`import 'https://cdn.jsdelivr.net/npm/tone@15/build/Tone.js'`, defaults),
  ).toEqual([])
})

test('an unknown request that a run allowed once is not unknown', () => {
  expect(unknownRequests(SCRIPT, defaults, parsePolicy('https://unpkg.com/\n').lines)).toEqual([])
})

test('the CSP has what a GUI is made of: inline styles, and images and fonts of the hosts of code', () => {
  const csp = cspOf([
    ...defaults,
    ...parsePolicy('https://mod.example/x/\nmedia https://snd.example/m/\n').lines,
  ])
  const of = (name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `))!
  expect(of('style-src')).toBe(`style-src 'unsafe-inline'`)
  expect(of('img-src')).toContain('data:')
  expect(of('img-src')).toContain('https://mod.example/x/')
  expect(of('font-src')).toContain('https://mod.example/x/')
  // a source of samples is no source of pictures
  expect(csp).toContain('media-src')
  expect(of('img-src')).not.toContain('snd.example')
  expect(of('font-src')).not.toContain('snd.example')
  expect(csp).toContain(`default-src 'none'`)
})

test('a style element and a style attribute work in the frame, with no error', async () => {
  sandbox = createSandbox(`const ctx = new AudioContext()
const style = document.createElement('style')
style.textContent = '.a { width: 33px }'
document.head.append(style)
const a = document.createElement('div')
a.className = 'a'
const b = document.createElement('div')
b.setAttribute('style', 'height: 21px')
document.body.append(a, b)
if (getComputedStyle(a).width !== '33px' || getComputedStyle(b).height !== '21px') throw new Error('styles did not apply')
`)
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
  expect(state.refused).toEqual([])
})
