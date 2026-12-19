// What the agent did, kept in the browser for the user to read.
import { afterEach, beforeEach, expect, test } from 'vite-plus/test'
import { installAgent } from '../../src/agent/index.ts'
import { clearLog, logCall, readLog, readSession, SESSION_GAP } from '../../src/agent/log.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

const wada = () =>
  (window as unknown as { wada?: Record<string, (input?: unknown) => Promise<any>> }).wada!

const code = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

let uninstall: (() => void) | undefined
let session: Session | undefined
beforeEach(() => clearLog())
afterEach(() => {
  uninstall?.()
  session?.stop()
  clearLog()
})

function setup() {
  session = new Session()
  const w = new Workspace(session, code)
  uninstall = installAgent(w, {
    silent: () => true,
    examples: () => [],
    busy: () => {},
  })
  return w
}

test('a call that changes the document is kept with its steps and what became of each', async () => {
  setup()
  await wada().act!({ steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(1);' }] })
  const [entry] = readLog()
  expect(entry).toMatchObject({
    tool: 'act',
    ok: true,
    input: {
      steps: [{ action: 'setLines', from: 4, to: 4, code: { lines: 1, first: 'osc.start(1);' } }],
    },
    steps: [{ ok: true, changed: ['document'] }],
  })
  expect(entry!.ms).toBeGreaterThanOrEqual(0)
  expect(Date.parse(entry!.at)).toBeGreaterThan(Date.now() - 60_000)
})

test('a step that failed is kept with the reason', async () => {
  setup()
  await wada().act!({ steps: [{ action: 'setLines', from: 40, to: 40, code: 'x' }] })
  const [entry] = readLog()
  expect(entry!.ok).toBe(false)
  expect(JSON.stringify(entry!.steps)).toContain('not in a document')
})

test('a read is kept with what it asked, and not with the answer', async () => {
  setup()
  await wada().snapshot!({ document: false })
  await wada().query!({ kind: 'line', text: 'osc' })
  const log = readLog()
  expect(log.map((e) => e.tool)).toEqual(['snapshot', 'query'])
  expect(log[1]!.input).toEqual({ kind: 'line', text: 'osc' })
  expect(JSON.stringify(log)).not.toContain('"nodes"')
})

test('code is kept as its size and first line, not as text', async () => {
  const w = setup()
  const long = `${code}// ${'x'.repeat(5000)}\n`
  await wada().act!({ steps: [{ action: 'setSource', code: long }] })
  expect(w.code).toBe(long)
  expect(readLog()[0]!.input).toEqual({
    steps: [{ action: 'setSource', code: { lines: 5, first: 'const ctx = new AudioContext();' } }],
  })
  expect(JSON.stringify(readSession())).not.toContain('xxxxxxxx')
})

test('a long text that is not code is cut, and says how much was left out', async () => {
  setup()
  await wada().query!({ text: 'x'.repeat(1000) })
  const text = (readLog()[0]!.input as { text: string }).text
  expect(text.length).toBeLessThan(400)
  expect(text).toMatch(/\+\d+ characters/)
})

test('a call after a gap of 15 minutes begins a new session', () => {
  const t = Date.parse('2026-12-19T10:00:00Z')
  logCall('snapshot', {}, { ok: true }, 1, t)
  logCall('query', {}, { ok: true }, 1, t + SESSION_GAP)
  expect(readLog().map((e) => e.tool)).toEqual(['snapshot', 'query'])
  expect(readSession()!.started).toBe(new Date(t).toISOString())
  logCall('check', {}, { ok: true }, 1, t + 2 * SESSION_GAP + 1)
  expect(readLog().map((e) => e.tool)).toEqual(['check'])
  expect(readSession()!.started).toBe(new Date(t + 2 * SESSION_GAP + 1).toISOString())
})

test('only the latest calls are kept', async () => {
  setup()
  for (let i = 0; i < 530; i++) await wada().query!({ text: String(i) })
  const log = readLog()
  expect(log).toHaveLength(500)
  expect(log.at(-1)!.input).toEqual({ text: '529' })
  expect(log[0]!.input).toEqual({ text: '30' })
})

test('a storage that fails does not fail the call', async () => {
  setup()
  const real = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')!
  Object.defineProperty(Storage.prototype, 'setItem', {
    ...real,
    value: () => {
      throw new DOMException('full', 'QuotaExceededError')
    },
  })
  try {
    expect(await wada().snapshot!({})).toMatchObject({ ok: true })
  } finally {
    Object.defineProperty(Storage.prototype, 'setItem', real)
  }
})
