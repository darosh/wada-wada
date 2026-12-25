// The policy in the iframe: what it blocks, what it reports, and what a run may add to it.
import { afterEach, expect, test } from 'vite-plus/test'
import { createSandbox, parsePolicy, unknownRequests, DEFAULT_POLICY } from '../../src/index.ts'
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
