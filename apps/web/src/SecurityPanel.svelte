<script lang="ts">
  // Settings > Security policy: the hosts that a script may load from, one line each.
  import { DEFAULT_POLICY, parsePolicy } from '@wada-wada/sandbox'
  import Panel from './Panel.svelte'
  import { loadPolicyText, resetPolicy, savePolicyText } from './policy-store.ts'

  interface Props {
    onclose: () => void
  }
  let { onclose }: Props = $props()

  let text = $state(loadPolicyText())
  const errors = $derived(parsePolicy(text).errors)

  const save = () => {
    if (errors.length) return
    // the defaults as they are stay unsaved, so that a later release may change them
    if (text === DEFAULT_POLICY) resetPolicy()
    else savePolicyText(text)
    onclose()
  }
</script>

<Panel id="security" title="Security policy" {onclose} data-security>
  <textarea bind:value={text} spellcheck="false" aria-label="Security policy"></textarea>
  {#if errors.length}
    <p data-security-errors>
      {#each errors as error (error.line)}line {error.line}: {error.message}{'\n'}{/each}
    </p>
  {/if}
  <footer>
    <button class="go" onclick={() => (text = DEFAULT_POLICY)}>Defaults</button>
    <span class="gap"></span>
    <button class="go" onclick={onclose}>Cancel</button>
    <button class="go" disabled={errors.length > 0} onclick={save}>Save</button>
  </footer>
</Panel>

<style>
  textarea {
    height: 40vh;
    min-height: 0;
    resize: vertical;
    padding: 6px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font:
      12px/1.5 ui-monospace,
      monospace;
    letter-spacing: 0;
    white-space: pre;
  }
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .gap {
    flex: 1;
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
  button:hover:not(:disabled) {
    background: var(--row-hover);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  p {
    margin: 0;
    padding: 0 4px;
    overflow: auto;
    color: var(--error, #e66);
    font-size: 11px;
    white-space: pre-wrap;
  }
</style>
