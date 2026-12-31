<script lang="ts">
  // A script asks for an audio input (`getUserMedia`), which only a page of a real origin may ask the
  // browser for: its sandbox then has the origin of this page, as one with a chosen output device.
  import Panel from './Panel.svelte'

  let { onanswer }: { onanswer: (allowed: boolean, always?: boolean) => void } = $props()
</script>

<Panel
  id="permission-input"
  title="Allow this script to listen?"
  onclose={() => onanswer(false)}
  data-permission-input
>
  <p>
    The script asks for an audio input. For the browser to allow that, its code sandbox must be less
    isolated: scripts that import code from internet URLs could then read what is saved in
    <strong>{location.host}</strong>. Fine for your own scripts, risky for others'.
  </p>
  <p>Without it the script runs, and its call for the input fails.</p>
  <footer>
    <button class="go" data-permission-input-deny onclick={() => onanswer(false)}>Deny</button>
    <button class="go" data-permission-input-allow onclick={() => onanswer(true)}>
      Allow for this session
    </button>
    <button class="go" data-permission-input-always onclick={() => onanswer(true, true)}>
      Always allow
    </button>
  </footer>
</Panel>

<style>
  p {
    margin: 0;
    padding: 0 4px;
    color: var(--text-dim);
    font-size: 12px;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  button {
    min-width: 64px;
    padding: 4px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    white-space: nowrap;
    cursor: pointer;
  }
  button:hover {
    background: var(--row-hover);
  }
</style>
