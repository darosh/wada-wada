// What the agent did, kept in the browser for the user to read.
import { afterEach, beforeEach, expect, test } from 'vite-plus/test'
import { installAgent } from '../../src/agent/index.ts'
import { clearLog, DEBUG_KEY, readLog } from '../../src/agent/log.ts'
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
beforeEach(() => {
  clearLog()
  // the log is kept only for someone who asked for it
  localStorage.setItem(DEBUG_KEY, '1')
})
afterEach(() => {
  uninstall?.()
  session?.stop()
  clearLog()
  localStorage.removeItem(DEBUG_KEY)
})

function setup(enabled = true) {
  session = new Session()
  const w = new Workspace(session, code)
  uninstall = installAgent(w, {
    enabled: () => enabled,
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
    input: { steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(1);' }] },
    steps: [{ ok: true, changed: ['document'] }],
  })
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

test('a call that was refused because the page is off is kept too', async () => {
  setup(false)
  await wada().act!({ steps: [{ action: 'run' }] })
  expect(readLog()).toMatchObject([{ tool: 'act', ok: false, error: 'disabled' }])
})

test('a long text is cut, and says how much was left out', async () => {
  const w = setup()
  const long = `${code}// ${'x'.repeat(5000)}\n`
  await wada().act!({ steps: [{ action: 'setSource', code: long }] })
  expect(w.code).toBe(long)
  const text = (readLog()[0]!.input as { steps: { code: string }[] }).steps[0]!.code
  expect(text.length).toBeLessThan(2100)
  expect(text).toMatch(/\+\d+ characters/)
})

test('only the latest calls are kept', async () => {
  setup()
  for (let i = 0; i < 230; i++) await wada().query!({ text: String(i) })
  const log = readLog()
  expect(log).toHaveLength(200)
  expect(log.at(-1)!.input).toEqual({ text: '229' })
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

test('nothing is kept unless the debug key is set in the storage', async () => {
  setup()
  localStorage.removeItem(DEBUG_KEY)
  await wada().snapshot!({})
  await wada().act!({ steps: [{ action: 'setLines', from: 4, to: 4, code: 'osc.start(2);' }] })
  expect(readLog()).toEqual([])
  expect(localStorage.getItem('wada-wada:agent-log')).toBeNull()
  // and it is kept from the moment that the key is there
  localStorage.setItem(DEBUG_KEY, '1')
  await wada().snapshot!({})
  expect(readLog()).toHaveLength(1)
})
