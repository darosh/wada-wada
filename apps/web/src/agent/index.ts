// What an agent finds on the page: `window.wada`, which does nothing unless the user allowed it.
import type { Workspace } from '../workspace.svelte.ts'
import { act, type Step } from './act.ts'
import { describe } from './describe.ts'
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
  /** A call begins (1) or ends (-1), for the page to show that an agent is at work. */
  busy(delta: 1 | -1): void
}

/** The tools of the API, as `window.wada` has them. */
export type AgentApi = ReturnType<typeof makeApi>

function makeApi(w: Workspace, options: AgentOptions) {
  const guard =
    <I, O>(call: (input: I) => O | Promise<O>) =>
    async (input?: I) => {
      if (!options.enabled())
        return fail(
          'disabled',
          'The agent API is off. The user can turn it on in the menu: "Allow an AI agent to control this page".',
        )
      w.silentAgent = options.silent()
      options.busy(1)
      try {
        return await call((input ?? {}) as I)
      } finally {
        options.busy(-1)
      }
    }
  return {
    describe: guard(() => describe(w)),
    snapshot: guard((input: { limit?: number }) => snapshot(w, input.limit)),
    act: guard((input: { steps: Step[] }) => act(w, input)),
    query: guard((input: { text?: string; kind?: QueryKind; from?: number }) =>
      query(w, input, options.examples()),
    ),
    observe: guard((input: { seconds?: number; nodes?: string[] }) => observe(w, input)),
    check: guard(() => check(w)),
  }
}

/** Puts the API on `window.wada`. Gives the function that takes it away. */
export function installAgent(w: Workspace, options: AgentOptions) {
  const api = makeApi(w, options)
  const target = window as unknown as { wada?: AgentApi }
  target.wada = api
  // the browsers that have WebMCP offer the same tools to their own agents
  const unregister = registerWebMcp(api)
  return () => {
    unregister?.()
    if (target.wada === api) delete target.wada
  }
}
