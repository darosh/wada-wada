// What an agent finds on the page: `window.wada`, for an agent to drive the page.
import type { RunResult } from '@wada-wada/scenario'
import type { Workspace } from '../workspace.svelte.ts'
import { act, type Step } from './act.ts'
import { describe } from './describe.ts'
import { logCall } from './log.ts'
import { optimize, type OptimizeInput } from './music.ts'
import { check, observe } from './observe.ts'
import { query, type QueryKind } from './query.ts'
import { snapshot } from './snapshot.ts'
import { fail } from './types.ts'
import { registerWebMcp } from './webmcp.ts'

export interface AgentOptions {
  /** Runs of the agent send nothing to the output. */
  silent(): boolean
  /** The names of the examples that can be loaded. */
  examples(): string[]
  /** How long the agent may be quiet before its silent run is stopped, in ms. */
  idleMs?: number
  /** A call begins (1) or ends (-1), for the page to show that an agent is at work. */
  busy(delta: 1 | -1): void
  /** Opens a new file, as the menu does: the document that was open stays in its slot. */
  newFile?(): void
  /** `window.wada.scenario`: recording what is done. For the user in the console, not a tool. */
  scenario?: ScenarioConsole
}

export interface ScenarioConsole {
  record(): void
  stop(): string
  view(): string
  /** Shows the scenario panel, with what was recorded. */
  open(): void
  /** Plays a text as the panel does, at the speed (1 by default), and gives how it ended. */
  play(text: string, options?: { speed?: number }): Promise<RunResult>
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
      w.silentAgent = options.silent()
      clearTimeout(idle.timer)
      options.busy(1)
      const began = performance.now()
      let result: unknown
      try {
        result = await call((input ?? {}) as I)
        return result as O
      } finally {
        options.busy(-1)
        rest()
        // a call that threw is kept as one that failed
        logCall(
          tool,
          input,
          result ?? fail('exception', 'the call threw'),
          performance.now() - began,
        )
      }
    }
  return {
    describe: guard('describe', () => describe(w)),
    snapshot: guard('snapshot', (input: { limit?: number; document?: boolean }) =>
      snapshot(w, input.limit, input.document !== false),
    ),
    act: guard('act', (input: { steps: Step[] }) => act(w, input, options)),
    query: guard('query', (input: { text?: string; kind?: QueryKind; from?: number }) =>
      query(w, input, options.examples()),
    ),
    optimize: guard('optimize', (input: OptimizeInput) => optimize(input)),
    observe: guard('observe', (input: { seconds?: number; nodes?: string[] }) => observe(w, input)),
    check: guard('check', () => check(w)),
  }
}

/** Puts the API on `window.wada`. Gives the function that takes it away. */
export function installAgent(w: Workspace, options: AgentOptions) {
  const idle: { timer?: ReturnType<typeof setTimeout> } = {}
  const api = makeApi(w, options, idle)
  const target = window as unknown as { wada?: AgentApi & { scenario?: ScenarioConsole } }
  const offered = { ...api, ...(options.scenario && { scenario: options.scenario }) }
  target.wada = offered
  // the browsers that have WebMCP offer the same tools to their own agents
  const unregister = registerWebMcp(api)
  return () => {
    clearTimeout(idle.timer)
    unregister?.()
    if (target.wada === offered) delete target.wada
  }
}
