// A target of the scenario runner that is the whole app, in the page: what an agent has through
// `window.wada`, and the panel of the code, which only the page can open.
import type { Target, UiAction } from '@wada-wada/scenario'
import { vi, expect } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { fromClick } from '../../../../../packages/sandbox/tests/browser/click.ts'

type Api = Record<string, (input?: unknown) => Promise<any>>
const api = () => (window as unknown as { wada: Api }).wada

async function call<T = any>(tool: string, input?: unknown): Promise<T> {
  const result = await api()[tool]!(input)
  if (!result.ok) throw new Error(`${tool}: ${result.error.message}`)
  return result
}

/** The code is over the view: the panel has no `hidden` class. */
const codeShown = () => !document.querySelector('.over')?.classList.contains('hidden')

export function appTarget(): Target {
  return {
    // a run needs a click for the browser to start audio
    act: async (input) => {
      const go = () => api().act!(input)
      return input.steps.some((s) => s.action === 'run') ? await fromClick(go) : await go()
    },
    // all the nodes, as in the workspace target
    snapshot: async () => call('snapshot', { limit: 100_000 }),
    observe: async () => call('observe', { seconds: 0.3 }),
    check: async () => call('check'),
    restarts: async () => (await call('snapshot', { document: false })).run.restarts,
    restartReason: async () =>
      (await call('snapshot', { document: false })).run.restartReason ?? '',
    code: async () => (await call('snapshot')).document,
    async ui(action: UiAction) {
      const open = action === 'open editor'
      // Escape shows the code, and hides it
      if (codeShown() !== open) await userEvent.keyboard('{Escape}')
      await vi.waitFor(() => expect(codeShown()).toBe(open), 5_000)
    },
  }
}

export { codeShown }
