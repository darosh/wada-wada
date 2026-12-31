<script lang="ts">
  // Settings > Security policy: the hosts that a script may load from, one line each.
  import { DEFAULT_POLICY, parsePolicy } from '@wada-wada/sandbox'
  import Panel from './Panel.svelte'
  import { loadPolicyText, resetPolicy, savePolicyText } from './policy-store.ts'
  import { recallListening } from './preferences.ts'

  interface Props {
    onclose: () => void
    /** Saved: whether a document that asks for an audio input is let in without asking. */
    onlistening?: (on: boolean) => void
  }
  let { onclose, onlistening }: Props = $props()
  let listening = $state(recallListening())

  let text = $state(loadPolicyText())
  const errors = $derived(parsePolicy(text).errors)

  const save = () => {
    if (errors.length) return
    // the defaults as they are stay unsaved, so that a later release may change them
    if (text === DEFAULT_POLICY) resetPolicy()
    else savePolicyText(text)
    onlistening?.(listening)
    onclose()
  }
</script>

<Panel id="security" title="Security policy" {onclose} data-security>
  <textarea bind:value={text} spellcheck="false" aria-label="Security policy"></textarea>
  <label>
    <span class="mark">
      <input type="checkbox" bind:checked={listening} data-security-listening />
      <!-- feather: square, and check, as the checkboxes of the menu -->
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        {#if listening}<path d="M17 8.5l-7 7-3-3" />{/if}
      </svg>
    </span>
    <span>
      Let scripts that ask for an audio input listen without asking: their sandbox then has the
      origin of this page
    </span>
  </label>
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
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 4px;
    font-size: 12px;
    cursor: pointer;
  }
  .mark {
    position: relative;
    flex: none;
    width: 16px;
    height: 16px;
  }
  /* the real box is there for the keyboard and the screen reader, under the drawn one */
  .mark input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .mark svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: none;
  }
  .mark input:focus-visible + svg {
    outline: 1px dashed currentColor;
    outline-offset: 2px;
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
