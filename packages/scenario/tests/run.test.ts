import { expect, test } from 'vite-plus/test'
import { parse, run, type Command, type Target } from '../src/index.ts'

type Peek = Awaited<ReturnType<Target['snapshot']>>

/** A target that records the steps it was given. */
function fake(over: Partial<Target> & { snap?: Peek } = {}) {
  const seen: Record<string, unknown>[] = []
  let restarts = 0
  const target: Target = {
    async act({ steps }) {
      seen.push(...steps)
      return { ok: true, steps: steps.map(() => ({ ok: true })) }
    },
    async snapshot() {
      return over.snap ?? { nodes: [], edges: [] }
    },
    async observe() {
      return { destinations: [{ peak: 0.4, rms: 0.2 }] }
    },
    async check() {
      return { findings: [] }
    },
    restarts: () => restarts,
    code: () => 'const a = 1',
    ...over,
  }
  return { target, seen, bump: () => restarts++, set: (n: number) => (restarts = n) }
}

const go = (text: string, target: Target, options = {}) => {
  const parsed = parse(text)
  if (!parsed.ok) throw new Error(parsed.errors[0]!.message)
  return run(parsed.scenario, target, options)
}

test('expect restart counts from the run step', async () => {
  const f = fake()
  f.set(3)
  expect(await go('run\nexpect restart 0', f.target)).toEqual({ ok: true })
  const g = fake()
  g.set(3)
  const result = await go('run\nexpect restart 0\nexpect restart 1', {
    ...g.target,
    async act(input) {
      g.bump()
      return g.target.act(input)
    },
  })
  // the run step bumped to 4 and is the baseline; the next step does not exist: 0 passes, 1 fails
  expect(result).toMatchObject({ ok: false, line: 3 })
  expect((result as { message: string }).message).toContain('expected 1')
  expect((result as { message: string }).message).toContain('got 0')
})

test('a step after the run step that restarts is counted', async () => {
  const f = fake()
  const target: Target = {
    ...f.target,
    async act(input) {
      if (input.steps[0]!.action === 'add') f.bump()
      return f.target.act(input)
    },
  }
  expect(await go('run\nadd GainNode\nexpect restart 1', target)).toEqual({ ok: true })
})

test('reset restart zeroes it', async () => {
  const f = fake()
  const target: Target = {
    ...f.target,
    async act(input) {
      f.bump()
      return f.target.act(input)
    },
  }
  expect(
    await go('run\nadd A\nadd B\nexpect restart 2\nreset restart\nexpect restart 0', target),
  ).toEqual({
    ok: true,
  })
})

test('an alias is replaced by the created id', async () => {
  const f = fake({
    async act({ steps }) {
      f.seen.push(...steps)
      return {
        ok: true,
        steps: steps.map((s) =>
          s.action === 'add' ? { ok: true, created: 'delay2' } : { ok: true },
        ),
      }
    },
  })
  await go('add DelayNode as d\nconnect osc d\ngroup g d osc', f.target)
  expect(f.seen[1]).toMatchObject({ from: 'osc', to: 'delay2' })
  expect(f.seen[2]).toMatchObject({ members: ['delay2', 'osc'] })
})

test('a failed step stops the run at its line', async () => {
  const f = fake({
    async act({ steps }) {
      f.seen.push(...steps)
      return { ok: true, steps: [{ ok: false, error: { code: 'unknown', message: 'no node x' } }] }
    },
  })
  const result = await go('connect x y\nconnect a b', f.target)
  expect(result).toMatchObject({ ok: false, line: 1 })
  expect((result as { message: string }).message).toContain('unknown')
  expect(f.seen).toHaveLength(1)
})

test('a failed call of act stops the run too', async () => {
  const f = fake({
    async act() {
      return { ok: false, error: { code: 'busy', message: 'typed over' } }
    },
  })
  expect(await go('run', f.target)).toMatchObject({ ok: false, line: 1 })
})

test('try keeps going, and expect error checks the code', async () => {
  const f = fake({
    async act() {
      return { ok: true, steps: [{ ok: false, error: { code: 'unknown', message: 'no' } }] }
    },
  })
  expect(await go('try connect x y\nexpect error unknown', f.target)).toEqual({ ok: true })
  expect(await go('try connect x y\nexpect error syntax', f.target)).toMatchObject({
    ok: false,
    line: 2,
  })
  expect(await go('expect error syntax', f.target)).toMatchObject({ ok: false })
})

test('wait is scaled by speed', async () => {
  const slept: number[] = []
  const f = fake()
  await go('wait 100\nspeed 4\nwait 400', f.target, {
    sleep: async (ms: number) => void slept.push(ms),
  })
  expect(slept).toEqual([100, 100])
  slept.length = 0
  await go('wait 100', f.target, { speed: 2, sleep: async (ms: number) => void slept.push(ms) })
  expect(slept).toEqual([50])
})

const snap: Peek = {
  nodes: [{ id: 'osc', type: 'OscillatorNode', params: { frequency: 220 } }],
  edges: [{ id: 'osc>destination' }],
}

test('node, edge and param expectations pass and fail', async () => {
  const t = fake({ snap }).target
  const ok = [
    'expect node osc',
    'expect node osc type OscillatorNode',
    'expect no node gain',
    'expect edge osc>destination',
    'expect no edge a>b',
    'expect param osc frequency = 220',
    'expect param osc frequency < 300',
    'expect param osc frequency > 100',
  ]
  for (const line of ok) expect(await go(line, t), line).toEqual({ ok: true })
  const bad = [
    'expect node gain',
    'expect node osc type GainNode',
    'expect no node osc',
    'expect edge a>b',
    'expect no edge osc>destination',
    'expect param osc frequency = 221',
    'expect param osc detune = 0',
    'expect param gain gain = 1',
  ]
  for (const line of bad) expect(await go(line, t), line).toMatchObject({ ok: false, line: 1 })
})

test('a missing thing is named in the message', async () => {
  const t = fake({ snap }).target
  expect(await go('expect param gain gain = 1', t)).toMatchObject({
    message: expect.stringContaining('gain'),
  })
  expect(await go('expect edge a>b', t)).toMatchObject({ message: expect.stringContaining('a>b') })
})

test('code, check and level expectations', async () => {
  const t = fake({
    async check() {
      return { findings: [{ code: 'mono' }] }
    },
  }).target
  expect(await go('expect code contains "const a"', t)).toEqual({ ok: true })
  expect(await go('expect code lacks "const b"', t)).toEqual({ ok: true })
  expect(await go('expect code lacks "const a"', t)).toMatchObject({ ok: false })
  expect(await go('expect code contains zzz', t)).toMatchObject({ ok: false })
  expect(await go('expect check mono', t)).toEqual({ ok: true })
  expect(await go('expect check clean', t)).toMatchObject({ ok: false })
  expect(await go('expect check clean', fake().target)).toEqual({ ok: true })
  expect(await go('expect peak < 0.5\nexpect rms > 0.1', t)).toEqual({ ok: true })
  expect(await go('expect peak > 0.5', t)).toMatchObject({ ok: false })
})

test('an alias is replaced in expectations too, also inside an edge id', async () => {
  const f = fake({
    snap: {
      nodes: [{ id: 'delay2', type: 'DelayNode', params: { delayTime: 0.1 } }],
      edges: [{ id: 'delay2>destination' }],
    },
    async act({ steps }) {
      return { ok: true, steps: steps.map(() => ({ ok: true, created: 'delay2' })) }
    },
  })
  const text =
    'add DelayNode as d\nexpect node d type DelayNode\nexpect edge d>destination\nexpect param d delayTime < 1'
  expect(await go(text, f.target)).toEqual({ ok: true })
})

test('a command of the page goes to the target, which may not have it', async () => {
  const seen: string[] = []
  const f = fake({
    async ui(action) {
      seen.push(action)
    },
  })
  expect(await go('open editor\nclose editor', f.target)).toEqual({ ok: true })
  expect(seen).toEqual(['open editor', 'close editor'])
  expect(await go('open editor', fake().target)).toMatchObject({
    ok: false,
    line: 1,
    message: expect.stringContaining('editor'),
  })
})

test('restarts and code may come from a promise, and the reason is in the message', async () => {
  let n = 0
  const f = fake({
    restarts: async () => n,
    code: async () => 'const a = 1',
    restartReason: async () => 'the text changed before its end, near line 4',
    async act(input) {
      n++
      return { ok: true, steps: input.steps.map(() => ({ ok: true })) }
    },
  })
  expect(await go('run\nadd GainNode\nexpect restart 0', f.target)).toMatchObject({
    ok: false,
    line: 3,
    message: expect.stringContaining('near line 4'),
  })
  expect(await go('expect code contains "const a"', f.target)).toEqual({ ok: true })
})

test('speed is read at each sleep and multiplied by the speed line', async () => {
  const slept: number[] = []
  let now = 1
  const f = fake()
  const result = await go('run\nspeed 2\nwait 100\nstop', f.target, {
    pause: 600,
    speed: () => now,
    sleep: async (ms: number) => void slept.push(ms),
    onLine: (c: Command) => {
      if (c.line === 4) now = 3
    },
  })
  expect(result).toEqual({ ok: true })
  expect(slept).toEqual([600, 50, 100])
})

test('no pause before expect', async () => {
  const slept: number[] = []
  const f = fake()
  await go('expect restart 0', f.target, {
    pause: 600,
    sleep: async (ms: number) => void slept.push(ms),
  })
  expect(slept).toEqual([])
})

test('abort ends a long wait', async () => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 10)
  const result = await go('wait 60000', fake().target, { signal: controller.signal })
  expect(result).toEqual({ ok: false, line: 1, message: 'stopped', aborted: true })
})

test('aliases are replaced inside an edge of disconnect', async () => {
  const seen: unknown[] = []
  const f = fake({
    async act({ steps }) {
      seen.push(...steps)
      return { ok: true, steps: steps.map(() => ({ ok: true, created: 'gain' })) }
    },
  })
  await go('add GainNode as $g\ndisconnect osc>$g', f.target)
  expect(seen[1]).toEqual({ action: 'disconnect', edge: 'osc>gain' })
})

test('expect pending looks again until the app says so', async () => {
  let looks = 0
  const f = fake()
  const target: Target = {
    ...f.target,
    async snapshot() {
      return { nodes: [], edges: [], run: { pending: ++looks > 2 } }
    },
  }
  expect(await go('expect pending true', target, { sleep: async () => {} })).toEqual({ ok: true })
  expect(await go('expect pending false', target)).toMatchObject({ ok: false, line: 1 })
})

test('commands of the page go to the target in order, and a failure ends the run with its reason', async () => {
  const seen: unknown[] = []
  const f = fake({
    async page(action) {
      seen.push(action)
      if (action.do === 'theme' && action.name === 'bad') return 'unknown theme "bad"'
    },
  })
  const text = 'theme neon\ncamera 0 0 0 100 0 0\nscreenshot a\nload example cs-80'
  expect(await go(text, f.target)).toEqual({ ok: true })
  expect(seen.map((a) => (a as { do: string }).do)).toEqual([
    'theme',
    'camera',
    'screenshot',
    'loadExample',
  ])
  expect(await go('theme bad\nscreenshot', f.target)).toEqual({
    ok: false,
    line: 1,
    message: 'unknown theme "bad"',
  })
})

test('a target that is only the document refuses the page, except a screenshot, which is none', async () => {
  expect(await go('theme neon', fake().target)).toMatchObject({
    ok: false,
    line: 1,
    message: expect.stringContaining('whole app'),
  })
  expect(await go('screenshot a', fake().target)).toEqual({ ok: true })
  expect(await go('record video\nrecord stop', fake().target)).toEqual({ ok: true })
})

test('the pause before a step is also before a page command', async () => {
  const waits: number[] = []
  const f = fake({ page: async () => undefined })
  await go('theme neon\nscreenshot', f.target, {
    pause: 500,
    sleep: async (ms: number) => void waits.push(ms),
  })
  expect(waits.filter((ms) => ms === 500)).toHaveLength(2)
})

test('select names a node by its alias too', async () => {
  const seen: unknown[] = []
  const f = fake({
    async act({ steps }) {
      return { ok: true, steps: steps.map(() => ({ ok: true, created: 'gain3' })) }
    },
    async page(action) {
      seen.push(action)
    },
  })
  expect(await go('add GainNode as g\nselect g\nselect osc\nselect none', f.target)).toEqual({
    ok: true,
  })
  expect(seen).toEqual([
    { do: 'select', node: 'gain3' },
    { do: 'select', node: 'osc' },
    { do: 'select' },
  ])
  expect(await go('select osc', fake().target)).toMatchObject({
    ok: false,
    message: expect.stringContaining('whole app'),
  })
})

test('show and hide go to the page, which only the whole app has', async () => {
  const seen: unknown[] = []
  const f = fake({
    async page(action) {
      seen.push(action)
    },
  })
  expect(await go('show hud\nhide info', f.target)).toEqual({ ok: true })
  expect(seen).toEqual([
    { do: 'hud', show: true },
    { do: 'info', show: false },
  ])
  expect(await go('hide hud', fake().target)).toMatchObject({
    ok: false,
    message: expect.stringContaining('whole app'),
  })
})
