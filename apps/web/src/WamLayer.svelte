<script lang="ts">
  // What the modules show over the picture: the window of the GUI of the one that was clicked.
  import WamWindow from './WamWindow.svelte'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
</script>

{#if session.guiNode}
  {#key session.guiNode}
    <WamWindow {session} node={session.guiNode} />
  {/key}
{/if}
