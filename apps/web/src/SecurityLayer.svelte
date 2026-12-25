<script lang="ts">
  // What the security policy shows over the picture: the question of a run that wants a host
  // outside it, and the panel that edits it (Settings > Security policy).
  import PermissionDialog from './PermissionDialog.svelte'
  import SecurityPanel from './SecurityPanel.svelte'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
</script>

{#if session.asking}
  <PermissionDialog
    requests={session.asking}
    onanswer={(decision, lines) => session.answer(decision, lines)}
  />
{/if}

{#if session.policyOpen}
  <SecurityPanel onclose={() => (session.policyOpen = false)} />
{/if}
