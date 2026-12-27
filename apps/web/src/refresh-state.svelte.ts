// What the refresh button says of the text and what plays, and what its key does.
import { syntaxError } from '@wada-wada/graph'
import { hotkey } from './hotkeys.ts'
import type { Session } from './session.svelte.ts'
import type { Workspace } from './workspace.svelte.ts'

/**
 * The state is a shape of the button: in step, a change on its way, typed code to apply, pending
 * changes to run again for, or code that does not parse.
 */
export type Sync = 'idle' | 'busy' | 'apply' | 'restart' | 'broken'

export function refreshState(session: Session, workspace: Workspace) {
  /** The text is not the one that plays. */
  const edited = $derived(session.source !== undefined && session.source !== workspace.code)
  /** Why the typed code can't be applied, or empty. */
  const unparsed = $derived(edited ? (syntaxError(workspace.code) ?? '') : '')
  const sync = $derived<Sync>(
    unparsed
      ? 'broken'
      : edited
        ? 'apply'
        : session.pending
          ? 'restart'
          : session.loading || (session.playing && !session.ready)
            ? 'busy'
            : 'idle',
  )
  const key = hotkey('Mod+Enter')
  /** What is said beside the button while something waits: the key in brackets is the shortcut of the tooltip. */
  const tip = $derived(
    {
      broken: `The code does not parse\n${unparsed}`,
      apply: `Code changed, apply (${key})`,
      restart: `Pending changes, restart (${key})`,
      busy: 'Adding to what plays…',
      idle: `Run again (${key})`,
    }[sync],
  )
  return {
    get edited() {
      return edited
    },
    get sync() {
      return sync
    },
    get tip() {
      return tip
    },
    /** Applies typed code, else runs again, which also brings what is pending. */
    refresh: () => {
      if (edited) workspace.applyTyped()
      else if (sync === 'idle' || sync === 'restart') void session.run(workspace.code)
    },
  }
}
