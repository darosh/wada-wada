// What an agent finds on the page: `window.wada`, which does nothing unless the user allowed it.
import type { Workspace } from '../workspace.svelte.ts'
import { act, type Step } from './act.ts'
import { describe } from './describe.ts'
import { logCall } from './log.ts'
import { check, observe } from './observe.ts'
import { query, type QueryKind } from './query.ts'
import { snapshot } from './snapshot.ts'
import { fail } from './types.ts'
import { registerWebMcp } from './webmcp.ts'

export interface AgentOptions {
  /** The user has allowed an agent to control the page. */
  enabled(): boolean
  /** Runs of the agent send nothing to the output. */
  silent(): boolean
  /** The names of the examples that can be loaded. */
  examples(): string[]
  /** How long the agent may be quiet before its silent run is stopped, in ms. */
  idleMs?: number
  /** A call begins (1) or ends (-1), for the page to show that an agent is at work. */
  busy(delta: 1 | -1): void
}

/** The tools of the API, as `window.wada` has them. */
export type AgentApi = ReturnType<typeof makeApi>

/** How long a silent run of the agent goes on after its last call. */
const IDLE = 30_000

function makeApi(
  w: Workspace,
  options: AgentOptions,
  idle: { timer?: ReturnType<typeof setTimeout> },
) {
  /** The agent is done for now: its silent run is not left to run for nobody. */
  const rest = () => {
    clearTimeout(idle.timer)
    idle.timer = setTimeout(() => {
      if (w.session.playing && w.session.silent) w.session.stop()
    }, options.idleMs ?? IDLE)
  }
  const guard =
    <I, O>(tool: string, call: (input: I) => O | Promise<O>) =>
    async (input?: I) => {
      if (!options.enabled()) {
        const refused = fail(
          'disabled',
          'The agent API is off. The user can turn it on in the menu: "Allow an AI agent to control this page".',
        )
        logCall(tool, input, refused)
        return refused
      }
      w.silentAgent = options.silent()
      clearTimeout(idle.timer)
      options.busy(1)
      let result: unknown
      try {
        result = await call((input ?? {}) as I)
        return result as O
      } finally {
        options.busy(-1)
        rest()
        // a call that threw is kept as one that failed
        logCall(tool, input, result ?? fail('exception', 'the call threw'))
      }
    }
  return {
    describe: guard('describe', (input: { sections?: string[] }) => describe(w, input.sections)),
    snapshot: guard('snapshot', (input: { limit?: number; document?: boolean }) =>
      snapshot(w, input.limit, input.document !== false),
    ),
    act: guard('act', (input: { steps: Step[] }) => act(w, input)),
    query: guard('query', (input: { text?: string; kind?: QueryKind; from?: number }) =>
      query(w, input, options.examples()),
    ),
    observe: guard('observe', (input: { seconds?: number; nodes?: string[] }) => observe(w, input)),
    check: guard('check', () => check(w)),
  }
}

/** Puts the API on `window.wada`. Gives the function that takes it away. */
export function installAgent(w: Workspace, options: AgentOptions) {
  const idle: { timer?: ReturnType<typeof setTimeout> } = {}
  const api = makeApi(w, options, idle)
  const target = window as unknown as { wada?: AgentApi }
  target.wada = api
  // the browsers that have WebMCP offer the same tools to their own agents
  const unregister = registerWebMcp(api)
  return () => {
    clearTimeout(idle.timer)
    unregister?.()
    if (target.wada === api) delete target.wada
  }
}
