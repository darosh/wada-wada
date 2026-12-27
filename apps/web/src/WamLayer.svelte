<script lang="ts">
  // What the modules show over the picture: the window of the GUI of the one that was clicked.
  import WamWindow from './WamWindow.svelte'
  import type { Session } from './session.svelte.ts'

  let {
    session,
    onsave,
  }: {
    session: Session
    /** Writes the state of a module in the code. False when that cannot be done. */
    onsave: (node: string, state: unknown) => boolean
  } = $props()

  // The window is shown when the GUI is there to give it its size: it is put in its place with that, and it does not grow
  // from a small one after it was opened. It stays for another module, which takes its place in it.
  let shown = $state(false)
  $effect(() => {
    if (!session.guiNode) shown = false
    else if (session.guiSize || session.guiNone || session.guiWhy) shown = true
  })
</script>

{#if session.guiNode && shown}
  <WamWindow {session} node={session.guiNode} {onsave} />
{/if}
