// A target of the scenario runner over a workspace, for the tests.
import { fromClick } from '../../../../../packages/sandbox/tests/browser/click.ts'
import { workspaceTarget } from '../../../src/scenario/target.ts'
import type { Workspace } from '../../../src/workspace.svelte.ts'

export const scenarioTarget = (w: Workspace) =>
  // a run needs a click for the browser to start audio
  workspaceTarget(w, {
    around: async (steps, call) =>
      steps.some((s) => s.action === 'run') ? await fromClick(call) : await call(),
  })
