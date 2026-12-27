// A script that loads from a host outside the policy: the session asks, and goes on with the answer.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { DEFAULT_POLICY } from '@wada-wada/sandbox'
import {
  addLine,
  currentPolicy,
  loadPolicyText,
  resetPolicy,
  savePolicyText,
} from '../../src/policy-store.ts'
import { Session } from '../../src/session.svelte.ts'

const URL_ = 'https://unpkg.com/lodash-es@4.17.21/identity.js'
const SOURCE = `const m = await import('${URL_}')\nconst ctx = new AudioContext()\n`
const LINE = 'https://unpkg.com/lodash-es@4.17.21/'

let session: Session
beforeEach(() => {
  resetPolicy()
  session = new Session()
})
afterEach(() => {
  session.dispose()
  resetPolicy()
})

test('the policy is the defaults until it is saved, and Defaults brings them back', () => {
  expect(loadPolicyText()).toBe(DEFAULT_POLICY)
  savePolicyText(`${DEFAULT_POLICY}${LINE}\n`)
  expect(loadPolicyText()).toContain(LINE)
  expect(currentPolicy().map((l) => l.url)).toContain(LINE)
  resetPolicy()
  expect(loadPolicyText()).toBe(DEFAULT_POLICY)
})

test('a line is added to the defaults when nothing was saved', () => {
  addLine(LINE)
  expect(loadPolicyText()).toBe(`${DEFAULT_POLICY}${LINE}\n`)
})

test('a run that loads from a new host waits for an answer, and builds nothing before it', async () => {
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking?.map((r) => r.url)).toEqual([URL_]))
  expect(session.playing).toBe(false)
  session.answer('deny', [])
  await vi.waitFor(() => expect(session.ready).toBe(true))
})

test('allow for the session runs it, and so do the next runs and a warm-up, without asking', async () => {
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('session', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.errors).toEqual([])
  expect(loadPolicyText()).toBe(DEFAULT_POLICY)
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.ready).toBe(true))
  void session.warmup(SOURCE)
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.asking).toBeUndefined()
  expect(session.errors).toEqual([])
})

test('a new session asks again', async () => {
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('session', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  session.dispose()
  session = new Session()
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('deny', [])
})

test('always runs it, keeps the line, and the next run does not ask', async () => {
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('always', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(loadPolicyText()).toContain(LINE)
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.asking).toBeUndefined()
  expect(session.errors).toEqual([])
})

test('deny runs without it, names the host in the errors, and is not asked again', async () => {
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('deny', [])
  await vi.waitFor(() => expect(session.errors.join('\n')).toContain('unpkg.com'))
  void session.run(SOURCE)
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.asking).toBeUndefined()
})

test('a host that the scan cannot see is asked about when the run is refused it', async () => {
  const hidden = `const base = 'https://unpkg.com/lodash-es@4.17.21/'\nconst m = await import(base + 'identity.js')\n`
  void session.run(hidden)
  await vi.waitFor(() => expect(session.asking?.[0]?.url).toContain('https://unpkg.com/'))
  session.answer('session', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  await vi.waitFor(() => expect(session.errors).toEqual([]))
})

test('a run that may not ask, of an agent, does not: its errors name the host and the line to add', async () => {
  void session.run(SOURCE, false, true, false)
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.asking).toBeUndefined()
  const errors = session.errors.join('\n')
  expect(errors).toContain('unpkg.com')
  expect(errors).toContain(`add "${LINE}" in Settings > Security policy`)
})

test('a warm-up, which is what loading a file does, asks too, and goes on with the answer', async () => {
  void session.warmup(SOURCE)
  await vi.waitFor(() => expect(session.asking?.map((r) => r.url)).toEqual([URL_]))
  session.answer('session', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  expect(session.errors).toEqual([])
})

test('a warm-up denied goes on and shows the errors', async () => {
  void session.warmup(SOURCE)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('deny', [])
  await vi.waitFor(() => expect(session.errors.join('\n')).toContain('unpkg.com'))
})

test('a warm-up of a host that the scan cannot see asks when the frame refuses it, and warms up again with the answer', async () => {
  const hidden = `const base = 'https://unpkg.com/lodash-es@4.17.21/'\nconst m = await import(base + 'identity.js')\n`
  void session.warmup(hidden)
  await vi.waitFor(() => expect(session.asking?.[0]?.url).toContain('https://unpkg.com/'))
  session.answer('session', [LINE])
  await vi.waitFor(() => expect(session.ready).toBe(true))
  await vi.waitFor(() => expect(session.errors).toEqual([]))
})

test('a warm-up of such a host that is denied shows the errors, and does not ask again', async () => {
  const hidden = `const base = 'https://unpkg.com/lodash-es@4.17.21/'\nconst m = await import(base + 'identity.js')\n`
  void session.warmup(hidden)
  await vi.waitFor(() => expect(session.asking).toBeDefined())
  session.answer('deny', [])
  await vi.waitFor(() => expect(session.errors.join('\n')).toContain('unpkg.com'))
  expect(session.asking).toBeUndefined()
})
