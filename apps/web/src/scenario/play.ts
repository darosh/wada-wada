// A scenario of the panel, run in the app, in a file of its own.
import {
  run,
  type PageAction,
  type RunOptions,
  type Scenario,
  type UiAction,
} from '@wada-wada/scenario'
import { tick } from 'svelte'
import type { Workspace } from '../workspace.svelte.ts'
import type { RenderHooks } from '../render/renderer.ts'
import { workspaceTarget } from './target.ts'

/** How long the player waits before each step, at speed 1. */
const PAUSE = 600

export interface PlayerPage {
  workspace: Workspace
  /** The number of the slot that the code is kept in. */
  slot(): number | undefined
  /** Opens a new file in a slot of its own, as the menu does. */
  create(): void
  /** Puts the text of a new file in the slot that is open. */
  reload(): void
  /** Shows or hides the code. */
  ui(action: UiAction): void
  /** Does a command of the page, or says why it cannot. */
  page(action: PageAction): Promise<string | void>
}

export function createPlayer(page: PlayerPage) {
  const { workspace } = page
  /** The file that scenarios run in: its slot, and the text that the last one left there. */
  let scratch: { slot: number; code: string } | undefined

  /**
   * A file for a scenario to start in, so that the document that is open stays as it is. The one
   * made for the last is used again when it is open and as it was left, or when the run has it.
   */
  function file(mine: boolean) {
    if (scratch && page.slot() === scratch.slot && (mine || workspace.code === scratch.code))
      page.reload()
    else page.create()
    const slot = page.slot()
    scratch = slot === undefined ? undefined : { slot, code: workspace.code }
  }

  return async (
    scenario: Scenario,
    options: Pick<RunOptions, 'speed' | 'signal' | 'onLine'>,
    /** A render of a video: its `run` and `stop` are the render's, and a `wait` is on its clock. */
    render?: RenderHooks,
  ) => {
    let mine = false
    const newFile = () => {
      file(mine)
      mine = true
    }
    // a scenario that does nothing of the source (it runs, films, records) goes on in the document
    // that is open: there is nothing for it to start from
    const inPlace = !scenario.commands.some(
      (c) =>
        (c.kind === 'step' && c.step.action !== 'run' && c.step.action !== 'stop') ||
        (c.kind === 'page' && c.action.do === 'loadExample'),
    )
    if (!inPlace) newFile()
    // the user is the one who runs it: it is heard
    workspace.silentAgent = false
    const made = workspaceTarget(workspace, {
      hooks: { user: true, newFile },
      async ui(action) {
        page.ui(action)
        await tick()
      },
      async page(action) {
        const why = await page.page(action)
        await tick()
        return why
      },
    })
    const target = render
      ? {
          ...made,
          act: async (input: Parameters<typeof made.act>[0]) => {
            const action = (input.steps as { action: string }[])[0]?.action
            if (action === 'run') await render.run()
            else if (action === 'stop') render.stop()
            else return await made.act(input)
            return { ok: true as const, steps: [{ ok: true }] }
          },
        }
      : made
    try {
      return await run(
        scenario,
        target as typeof made,
        render ? { ...options, sleep: render.sleep } : { ...options, pause: PAUSE },
      )
    } finally {
      if (scratch && page.slot() === scratch.slot) scratch.code = workspace.code
    }
  }
}
