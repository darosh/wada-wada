<script lang="ts">
  // The frame of the panels that float over the picture (the scenario, the hotkeys, the agent
  // session): one look, and one place, at the top in the middle. What is in them is theirs.
  import type { Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> {
    title: string
    /** What is in the header between the title and the close button. */
    actions?: Snippet
    children: Snippet
    onclose: () => void
  }
  let { title, actions, children, onclose, ...rest }: Props = $props()
</script>

<aside aria-label={title} {...rest}>
  <header>
    <strong>{title}</strong>
    <span class="actions">
      {@render actions?.()}
      <button onclick={onclose} aria-label="Close">✕</button>
    </span>
  </header>
  {@render children()}
</aside>

<style>
  /* as a menu of the hexagon: the same colours, of app.css */
  aside {
    position: absolute;
    top: 12px;
    left: 50%;
    translate: -50% 0;
    z-index: 11;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(480px, calc(100vw - 24px));
    max-height: calc(100vh - 96px);
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 8px;
    background: var(--menu-bg);
    backdrop-filter: blur(6px);
    color: var(--text);
    font-size: 13px;
    letter-spacing: 0;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  strong {
    padding-left: 4px;
  }
  .actions {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    min-width: 0;
  }
  button {
    padding: 4px 8px;
    border: none;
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
</style>
