// What is on the page for an agent: off unless the user allowed it, and the same answers as the functions.
import { afterEach, expect, test } from 'vite-plus/test'
import { installAgent } from '../../src/agent/index.ts'
import { query } from '../../src/agent/query.ts'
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
afterEach(() => {
  uninstall?.()
  session?.stop()
})

function setup(options: { enabled?: boolean; silent?: boolean; idle?: number } = {}) {
  session = new Session()
  const w = new Workspace(session, code)
  const state = {
    enabled: options.enabled ?? true,
    silent: options.silent ?? true,
    busy: [] as number[],
  }
  uninstall = installAgent(w, {
    enabled: () => state.enabled,
    silent: () => state.silent,
    examples: () => ['bach', 'drone', 'play-kick'],
    idleMs: options.idle,
    busy: (n) => state.busy.push(n),
  })
  return { w, state, session }
}

test('while the user has not allowed it, every call is refused and nothing is touched', async () => {
  const { w } = setup({ enabled: false })
  for (const name of ['describe', 'snapshot', 'query', 'observe', 'check']) {
    expect(await wada()[name]!({})).toMatchObject({ ok: false, error: { code: 'disabled' } })
  }
  const result = await wada().act!({ steps: [{ action: 'add', nodeType: 'GainNode' }] })
  expect(result).toMatchObject({ ok: false, error: { code: 'disabled' } })
  expect(result.error.message).toContain('menu')
  expect(w.code).toBe(code)
})

test('when it is allowed, a call changes the document and the next call sees it', async () => {
  const { w, session } = setup()
  await session.warmup(code)
  const made = await wada().act!({ steps: [{ action: 'add', nodeType: 'GainNode' }] })
  expect(made.ok && made.steps[0].created).toBe('gain')
  expect(w.code).toContain('new GainNode(ctx)')
  const seen = await wada().snapshot!({})
  expect(seen.ok && seen.nodes.map((n: { id: string }) => n.id)).toContain('gain')
  const checked = await wada().check!()
  expect(checked).toMatchObject({ ok: false, error: { code: 'not-running' } })
}, 30_000)

test('the page is told while a call is under way, and the setting of silence goes to the run', async () => {
  const { w, state } = setup({ silent: false })
  await wada().snapshot!({})
  expect(state.busy).toEqual([1, -1])
  expect(w.silentAgent).toBe(false)
  state.silent = true
  await wada().snapshot!({})
  expect(w.silentAgent).toBe(true)
})

test('what is not there any more is not on the page', () => {
  setup()
  expect(wada()).toBeDefined()
  uninstall!()
  uninstall = undefined
  expect(wada()).toBeUndefined()
})

test('node types that can be added, instruments and examples are found by name, a page at a time', () => {
  const { w } = setup()
  const delay = query(w, { kind: 'nodeType', text: 'delay' }, ['a'])
  expect(delay.ok && delay.items.map((i) => i.id)).toContain('DelayNode')
  const composites = query(w, { kind: 'nodeType', text: 'composite' }, [])
  expect(composites.ok && composites.items.map((i) => i.id)).toEqual([
    'CompositeSource',
    'CompositeFX',
  ])
  const examples = query(w, { kind: 'example', text: 'd' }, ['bach', 'drone', 'play-kick'])
  expect(examples.ok && examples.items.map((i) => i.id)).toEqual(['drone'])
  const many = Array.from({ length: 120 }, (_, i) => `ex${i}`)
  const first = query(w, { kind: 'example' }, many)
  expect(first.ok && first.items).toHaveLength(50)
  expect(first.ok && first.more).toBe(70)
  const next = query(w, { kind: 'example', from: 50 }, many)
  expect(next.ok && next.items[0]!.id).toBe('ex50')
  const last = query(w, { kind: 'example', from: 100 }, many)
  expect(last.ok && last.items).toHaveLength(20)
  expect(last.ok && last.more).toBeUndefined()
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('a silent run that the agent leaves is stopped when it has been idle for a while', async () => {
  const { session } = setup({ idle: 100 })
  session.playing = true
  session.silent = true
  await wada().snapshot!({})
  expect(session.playing).toBe(true)
  await sleep(250)
  expect(session.playing).toBe(false)
})

test('a call within that time keeps the run, and a run that is heard is never stopped', async () => {
  const { session } = setup({ idle: 150 })
  session.playing = true
  session.silent = true
  await wada().snapshot!({})
  await sleep(100)
  await wada().snapshot!({})
  await sleep(100)
  expect(session.playing).toBe(true)
  // the user's own run
  session.silent = false
  await wada().snapshot!({})
  await sleep(300)
  expect(session.playing).toBe(true)
})

test('the document is read in lines, and a word finds the lines that have it', async () => {
  setup()
  const all = await wada().query!({ kind: 'line' })
  expect(all.items).toEqual([
    { id: '1', label: 'const ctx = new AudioContext();' },
    { id: '2', label: 'const osc = new OscillatorNode(ctx, { frequency: 220 });' },
    { id: '3', label: 'osc.connect(ctx.destination);' },
    { id: '4', label: 'osc.start();' },
  ])
  const found = await wada().query!({ kind: 'line', text: 'OSC.' })
  expect(found.items.map((i: { id: string }) => i.id)).toEqual(['3', '4'])
  // `from` is a line number: the one to start at, counted from 1 as the ids are
  const first = await wada().query!({ kind: 'line', from: 1 })
  expect(first.items.map((i: { id: string }) => i.id)).toEqual(['1', '2', '3', '4'])
  const later = await wada().query!({ kind: 'line', from: 3 })
  expect(later.items.map((i: { id: string }) => i.id)).toEqual(['3', '4'])
  // with a text, the lines from there on that have it
  const from = await wada().query!({ kind: 'line', text: 'osc', from: 3 })
  expect(from.items.map((i: { id: string }) => i.id)).toEqual(['3', '4'])
})

test('a long document comes in pages of lines with the number of what is left', async () => {
  const { w } = setup()
  w.code = Array.from({ length: 120 }, (_, i) => `// line ${i + 1}`).join('\n')
  const page = await wada().query!({ kind: 'line' })
  expect(page.items).toHaveLength(50)
  expect(page.more).toBe(70)
  // what to ask for next, whatever the text: no counting by the agent
  expect(page.next).toBe(51)
  const rest = await wada().query!({ kind: 'line', from: page.next })
  expect(rest.items[0].id).toBe('51')
  expect(rest.items).toHaveLength(50)
  expect(rest.next).toBe(101)
  const last = await wada().query!({ kind: 'line', from: rest.next })
  expect(last.items.map((i: { id: string }) => i.id)).toHaveLength(20)
  expect(last.next).toBeUndefined()
  // the others go on by their offset, counted from 0
  const types = await wada().query!({ kind: 'nodeType' })
  const later = await wada().query!({ kind: 'nodeType', from: 5 })
  expect(later.items).toEqual(types.items.slice(5))
})

test('a snapshot can leave the document out', async () => {
  setup()
  const light = await wada().snapshot!({ document: false })
  expect(light.ok && light.document).toBeUndefined()
  expect(light.lines).toBe(4)
})

test('the lines that are read are those of the code, not of the layout block', async () => {
  const { w } = setup()
  w.setSource(`${code}\n/* @wada\n{\n  "version": 2\n}\n*/\n`, 'user')
  const lines = await wada().query!({ kind: 'line' })
  expect(lines.items.map((i: { id: string }) => i.id)).toEqual(['1', '2', '3', '4', '5'])
  expect(JSON.stringify(lines)).not.toContain('@wada')
})
