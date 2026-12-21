// A target of the scenario runner over a workspace, for the tests.
import { fromClick } from '../../../../../packages/sandbox/tests/browser/click.ts'
import { workspaceTarget } from '../../../src/scenario/target.ts'
import fresh from '../../../src/example-new.js?raw'
import type { Workspace } from '../../../src/workspace.svelte.ts'

export const scenarioTarget = (w: Workspace) =>
  // a run needs a click for the browser to start audio
  workspaceTarget(w, {
    // what a load does to the workspace in the app
    hooks: {
      newFile() {
        w.session.stop()
        w.code = fresh
        w.history = []
        void w.session.warmup(fresh)
      },
    },
    around: async (steps, call) =>
      steps.some((s) => s.action === 'run') ? await fromClick(call) : await call(),
  })
