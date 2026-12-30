import type { Command, Expectation, PageAction, Scenario, Step, UiAction } from './types.ts'

interface Failure {
  code: string
  message: string
}

/** What the runner needs of the app: the agent API, as `window.wada` has it, plus the restarts and the text. */
export interface Target {
  act(input: {
    steps: Step[]
  }): Promise<
    | { ok: true; steps: { ok: boolean; created?: string; error?: Failure }[] }
    | { ok: false; error: Failure }
  >
  snapshot(): Promise<{
    nodes: {
      id: string
      type: string
      params: Record<string, number>
      muted?: boolean
      soloed?: boolean
      bypassed?: boolean
    }[]
    edges: { id: string }[]
    /** `pending`: the text has a value that what plays does not have yet. */
    run?: { pending: boolean }
  }>
  observe(): Promise<{ destinations: { peak: number; rms: number }[] }>
  check(): Promise<{ findings: { code: string }[] }>
  /** How many times the document was run on the session so far. */
  restarts(): number | Promise<number>
  /** The text of the document. */
  code(): string | Promise<string>
  /** Why the last run was made when an edit made it, to say it when `expect restart` is not met. */
  restartReason?(): string | Promise<string>
  /** Does something to the page itself. Only a target that is the whole app has it. */
  ui?(action: UiAction): Promise<void>
  /** Does a thing of the page that only the whole app can: a theme, the camera, a shot. A text is why it could not. */
  page?(action: PageAction): Promise<string | void>
}

export interface RunOptions {
  /**
   * A `wait` of 100 ms lasts 100 / speed. A function is asked at each wait, for a slider. A `speed`
   * line of the scenario multiplies it.
   */
  speed?: number | (() => number)
  /** How long to wait before each step, in ms at speed 1: none unless given. */
  pause?: number
  /** Stops the run: before the next command, and in the middle of a wait. */
  signal?: AbortSignal
  sleep?: (ms: number) => Promise<void>
  /** Called before each command, for a player to show it. */
  onLine?: (command: Command) => void
}

export type RunResult = { ok: true } | { ok: false; line: number; message: string; aborted?: true }

const compare = (op: '=' | '<' | '>', actual: number, value: number) =>
  op === '=' ? actual === value : op === '<' ? actual < value : actual > value

interface State {
  baseline: number
  error?: string
}

type Judge<K extends Expectation['kind']> = (
  e: Extract<Expectation, { kind: K }>,
  target: Target,
  state: State,
) => Promise<string | undefined> | string | undefined

const presence = (found: unknown, absent: boolean | undefined, what: string) =>
  absent ? (found ? `${what} is there` : undefined) : found ? undefined : `there is no ${what}`

/** How each kind of expectation is judged: why it does not hold, or nothing when it does. */
const JUDGES: { [K in Expectation['kind']]: Judge<K> } = {
  async restart(e, target, state) {
    const got = (await target.restarts()) - state.baseline
    if (got === e.n) return undefined
    const reason = (await target.restartReason?.()) ?? ''
    return `restart: expected ${e.n}, got ${got}${reason ? ` (the last run was made because: ${reason})` : ''}`
  },
  async pending(e, target) {
    const pending = (await target.snapshot()).run?.pending ?? false
    return pending === e.pending ? undefined : `pending is ${pending}, expected ${e.pending}`
  },
  async node(e, target) {
    const node = (await target.snapshot()).nodes.find((n) => n.id === e.id)
    const why = presence(node, e.absent, `node '${e.id}'`)
    if (why || e.absent || !e.type || node!.type === e.type) return why
    return `node '${e.id}' is a ${node!.type}, not a ${e.type}`
  },
  async edge(e, target) {
    const edge = (await target.snapshot()).edges.find((x) => x.id === e.id)
    return presence(edge, e.absent, `edge '${e.id}'`)
  },
  async mix(e, target) {
    const node = (await target.snapshot()).nodes.find((n) => n.id === e.node)
    if (!node) return `there is no node '${e.node}'`
    const actual = node[e.what] ?? false
    return actual === e.on
      ? undefined
      : `${e.node} is ${actual ? e.what : `not ${e.what}`}, expected ${e.on ? '' : 'not '}${e.what}`
  },
  async param(e, target) {
    const node = (await target.snapshot()).nodes.find((n) => n.id === e.node)
    if (!node) return `there is no node '${e.node}'`
    const actual = node.params[e.param]
    if (actual === undefined) return `node '${e.node}' has no param '${e.param}'`
    return compare(e.op, actual, e.value)
      ? undefined
      : `${e.node}.${e.param} is ${actual}, expected ${e.op} ${e.value}`
  },
  async code(e, target) {
    const has = (await target.code()).includes(e.text)
    if (e.absent) return has ? `the code has '${e.text}'` : undefined
    return has ? undefined : `the code does not have '${e.text}'`
  },
  async check(e, target) {
    const codes = (await target.check()).findings.map((f) => f.code)
    if (e.clean) return codes.length ? `check found: ${codes.join(', ')}` : undefined
    return codes.includes(e.code!)
      ? undefined
      : `check did not find '${e.code}' (found: ${codes.join(', ') || 'nothing'})`
  },
  async level(e, target) {
    const { destinations } = await target.observe()
    const actual = Math.max(0, ...destinations.map((d) => d[e.what]))
    return compare(e.op, actual, e.value)
      ? undefined
      : `${e.what} is ${actual}, expected ${e.op} ${e.value}`
  },
  error(e, _target, state) {
    return state.error === e.code
      ? undefined
      : `error: expected '${e.code}', got ${state.error ? `'${state.error}'` : 'none'}`
  },
}

const judge = (e: Expectation, target: Target, state: State) =>
  (JUDGES[e.kind] as Judge<Expectation['kind']>)(e, target, state)

/** An edge id with the aliases replaced on either side of its `>`. */
const edgeId = (edge: string, aliases: Map<string, string>) =>
  edge
    .split('>')
    .map((end) => aliases.get(end) ?? end)
    .join('>')

/** Replaces the aliases that `add ... as` bound by the ids that the app made. */
function resolve(step: Step, aliases: Map<string, string>): Step {
  const swap = (v: unknown): unknown =>
    typeof v === 'string' ? (aliases.get(v) ?? v) : Array.isArray(v) ? v.map(swap) : v
  return Object.fromEntries(
    Object.entries(step).map(([k, v]) => [
      k,
      k === 'code' || k === 'action'
        ? v
        : k === 'edge' && typeof v === 'string'
          ? edgeId(v, aliases)
          : swap(v),
    ]),
  ) as Step
}

/** The expectation with the aliases replaced by ids, also those on either side of the `>` of an edge. */
function resolveExpectation(e: Expectation, aliases: Map<string, string>): Expectation {
  const id = (v: string) => aliases.get(v) ?? v
  if (e.kind === 'node') return { ...e, id: id(e.id) }
  if (e.kind === 'param' || e.kind === 'mix') return { ...e, node: id(e.node) }
  if (e.kind === 'edge') return { ...e, id: edgeId(e.id, aliases) }
  return e
}

/** Asks the page to do something, or says why it cannot. */
async function doUi(action: UiAction, target: Target): Promise<string | undefined> {
  if (!target.ui) return `'${action}' needs the whole app: this target is only the document`
  await target.ui(action)
  return undefined
}

/** Asks the page for a theme, a camera, a shot or an example. A shot is none where nothing takes it. */
async function doPage(
  action: PageAction,
  target: Target,
  aliases: Map<string, string>,
): Promise<string | undefined> {
  if (!target.page) {
    // where nothing takes a shot or a recording, they are none
    if (action.do === 'screenshot' || action.do === 'record') return undefined
    return `'${action.do}' needs the whole app: this target is only the document`
  }
  const resolved =
    action.do === 'select' && action.node !== undefined
      ? { ...action, node: aliases.get(action.node) ?? action.node }
      : action
  return (await target.page(resolved)) || undefined
}

/** Takes a step. The failure it ends the run with, if it does not hold. */
async function takeStep(
  command: Extract<Command, { kind: 'step' }>,
  target: Target,
  aliases: Map<string, string>,
  state: State,
): Promise<string | undefined> {
  const result = await target.act({ steps: [resolve(command.step, aliases)] })
  const step = result.ok ? result.steps[0] : undefined
  const error = result.ok ? step?.error : result.error
  if (error || (result.ok && !step?.ok)) {
    const failure = error ?? { code: 'failed', message: 'the step failed' }
    if (command.try) {
      state.error = failure.code
      return undefined
    }
    return `${command.step.action} failed: ${failure.code}: ${failure.message}`
  }
  state.error = undefined
  if (command.as && step?.created) aliases.set(command.as, step.created)
  if (command.step.action === 'run') state.baseline = await target.restarts()
  return undefined
}

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Sleeps, or ends at once when the run is aborted. */
function nap(ms: number, sleep: (ms: number) => Promise<void>, signal?: AbortSignal) {
  if (!signal) return sleep(ms)
  return new Promise<void>((resolve, reject) => {
    const done = () => resolve()
    if (signal.aborted) return done()
    signal.addEventListener('abort', done, { once: true })
    sleep(ms).then(() => {
      signal.removeEventListener('abort', done)
      resolve()
    }, reject)
  })
}

const stopped = (line: number) => ({ ok: false, line, message: 'stopped', aborted: true }) as const

/** Does what a command asks of the target: why the run ends, if it does. */
async function perform(
  command: Command,
  target: Target,
  aliases: Map<string, string>,
  state: State,
  sleep: (ms: number) => Promise<void>,
) {
  if (command.kind === 'reset') state.baseline = await target.restarts()
  else if (command.kind === 'ui') return doUi(command.action, target)
  else if (command.kind === 'page') return doPage(command.action, target, aliases)
  else if (command.kind === 'step') return takeStep(command, target, aliases, state)
  else if (command.kind === 'expect')
    return settled(resolveExpectation(command.expect, aliases), target, state, sleep)
  return undefined
}

/** A param is read off what plays, which tells a moment after an edit: it is given a second. */
async function settled(
  expectation: Parameters<typeof judge>[0],
  target: Target,
  state: State,
  sleep: (ms: number) => Promise<void>,
) {
  let why = await judge(expectation, target, state)
  for (
    let tries = 0;
    why && (expectation.kind === 'param' || expectation.kind === 'pending') && tries < 10;
    tries++
  ) {
    await sleep(100)
    why = await judge(expectation, target, state)
  }
  return why
}

/** Runs the commands in order. Stops at the first step that fails or expectation that does not hold. */
export async function run(
  scenario: Scenario,
  target: Target,
  options: RunOptions = {},
): Promise<RunResult> {
  const { sleep = timeout, speed = 1, pause = 0, signal } = options
  const aliases = new Map<string, string>()
  const state: State = { baseline: await target.restarts() }
  /** What the `speed` lines of the scenario say, on top of what the caller says. */
  let own = 1
  const rest = (ms: number) =>
    nap(ms / (own * (typeof speed === 'function' ? speed() : speed)), sleep, signal)
  for (const command of scenario.commands) {
    if (signal?.aborted) return stopped(command.line)
    options.onLine?.(command)
    if (pause && (command.kind === 'step' || command.kind === 'ui' || command.kind === 'page'))
      await rest(pause)
    if (command.kind === 'wait') await rest(command.ms)
    if (signal?.aborted) return stopped(command.line)
    if (command.kind === 'speed') own = command.factor
    const why = await perform(command, target, aliases, state, sleep)
    if (why) return { ok: false, line: command.line, message: why }
  }
  return { ok: true }
}
