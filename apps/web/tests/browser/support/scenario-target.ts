// A target of the scenario runner over a workspace: the agent API, called in the page.
import type { Target } from '@wada-wada/scenario'
import { fromClick } from '../../../../../packages/sandbox/tests/browser/click.ts'
import { act, type Step } from '../../../src/agent/act.ts'
import { check, observe } from '../../../src/agent/observe.ts'
import { snapshot } from '../../../src/agent/snapshot.ts'
import type { Workspace } from '../../../src/workspace.svelte.ts'

function unwrap<T extends object>(
  result: ({ ok: true } & T) | { ok: false; error: { message: string } },
) {
  if (!result.ok) throw new Error(result.error.message)
  return result
}

export function scenarioTarget(w: Workspace): Target {
  return {
    // a run needs a click for the browser to start audio
    act: async (input) => {
      const call = () => act(w, { steps: input.steps as Step[] })
      return input.steps.some((s) => s.action === 'run') ? await fromClick(call) : await call()
    },
    snapshot: async () => unwrap(snapshot(w)),
    observe: async () => unwrap(await observe(w, { seconds: 0.3 })),
    check: async () => unwrap(await check(w)),
    restarts: () => w.session.restarts,
    restartReason: () => w.session.restartReason,
    code: () => w.code,
  }
}
