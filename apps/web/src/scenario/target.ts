// A target of the scenario runner over a workspace: the agent API, called in the page. Not through
// `window.wada`, so that nothing of it is kept as what an agent did.
import type { Target } from '@wada-wada/scenario'
import { act, type Hooks, type Step } from '../agent/act.ts'
import { check, observe } from '../agent/observe.ts'
import { snapshot } from '../agent/snapshot.ts'
import type { Workspace } from '../workspace.svelte.ts'

export interface TargetOptions {
  hooks?: Hooks
  /** Makes each call of `act`, as for a test that gives it the click that a run needs. */
  around?: <T>(steps: Step[], call: () => Promise<T>) => Promise<T>
  ui?: Target['ui']
  page?: Target['page']
}

function unwrap<T extends object>(
  result: ({ ok: true } & T) | { ok: false; error: { message: string } },
) {
  if (!result.ok) throw new Error(result.error.message)
  return result
}

export function workspaceTarget(
  w: Workspace,
  { hooks, around = (_steps, call) => call(), ui, page }: TargetOptions = {},
): Target {
  return {
    act: (input) => {
      const steps = input.steps as Step[]
      return around(steps, () => act(w, { steps }, hooks))
    },
    // all the nodes: an expect may name one past the number that an agent is given
    snapshot: async () => unwrap(snapshot(w, Infinity)),
    observe: async () => unwrap(await observe(w, { seconds: 0.3 })),
    check: async () => unwrap(await check(w)),
    restarts: () => w.session.restarts,
    restartReason: () => w.session.restartReason,
    code: () => w.code,
    ...(ui ? { ui } : {}),
    ...(page ? { page } : {}),
  }
}
