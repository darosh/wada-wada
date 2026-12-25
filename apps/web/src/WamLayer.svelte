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
</script>

{#if session.guiNode}
  {#key session.guiNode}
    <WamWindow {session} node={session.guiNode} {onsave} />
  {/key}
{/if}
