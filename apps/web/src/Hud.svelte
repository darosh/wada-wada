<script lang="ts">
  // The buttons in the corner of the 3D view, and the menu of the hexagon.
  import type { Theme } from '@wada-wada/ui-3d'

  /** One line of the menu. */
  export type MenuItem =
    | { kind: 'check'; label: string; hint?: string; checked: boolean; run: () => void }
    | { kind: 'action'; label: string; hint?: string; run: () => void }
    | { kind: 'rule' }
    | { kind: 'heading'; label: string }
    | {
        kind: 'list'
        label: string
        hint?: string
        entries: { id: string; label: string; active: boolean }[]
        run: (id: string) => void
      }

  interface Props {
    /** The buttons take their colours from it. */
    theme: Theme
    playing: boolean
    /** The user is not doing anything: it fades out. */
    faded: boolean
    items: MenuItem[]
    /** The lines of the menu of the add button, or none when nothing can be added now. */
    additions?: MenuItem[]
    /** Why a node cannot be removed, or empty when it can, or `undefined` when none is selected. */
    removable: boolean
    /** What the remove button says it does, or why it cannot. */
    removeTitle?: string
    /** Something is selected: there is a button to remove it. */
    selected: boolean
    onrun: () => void
    onstop: () => void
    onremove: () => void
    /** The menu is open, or was closed: the hud stays while it is open. */
    onmenu: (open: boolean) => void
  }
  let {
    theme,
    playing,
    faded,
    items,
    additions,
    removable,
    removeTitle = 'Remove',
    selected,
    onrun,
    onstop,
    onremove,
    onmenu,
  }: Props = $props()

  /** Which menu is open: that of the hexagon or that of the add button. */
  let which = $state<'main' | 'add'>()
  const open = $derived(which !== undefined)
  const lines = $derived((which === 'add' ? additions : items) ?? [])
  let listed = $state<string>()

  function toggle(next = !open, menu: 'main' | 'add' = 'main') {
    // the other button, while one menu is open, opens its own
    which = next ? menu : undefined
    if (!next) listed = undefined
    onmenu(next)
  }

  function pressed(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.stopPropagation()
      toggle(false)
    }
  }
</script>

<svelte:window onkeydowncapture={pressed} />

<!-- the letters of the frame rate at rest, the brightest of the theme when lit -->
<div
  class="hud"
  class:faded={faded && !open}
  style:--button-fg="color-mix(in srgb, {theme.text} 40%, transparent)"
  style:--button-fg-hover={theme.selected}
  style:--button-bg="transparent"
  style:--button-bg-hover="color-mix(in srgb, {theme.grid} 60%, transparent)"
>
  {#if open}
    <!-- a click anywhere else closes it -->
    <button class="away" aria-label="Close the menu" tabindex="-1" onclick={() => toggle(false)}
    ></button>
    <div class="menu" role="menu" data-menu>
      {#each lines as item, i (i)}
        {#if item.kind === 'rule'}
          <hr />
        {:else if item.kind === 'heading'}
          <div class="heading">{item.label}</div>
        {:else if item.kind === 'list'}
          <button
            role="menuitem"
            class="row"
            data-menu-item={item.label}
            onclick={() => (listed = listed === item.label ? undefined : item.label)}
          >
            <span class="mark">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"
                ><path d={listed === item.label ? 'M6 9l6 6 6-6' : 'M9 18l6-6-6-6'} /></svg
              >
            </span>
            <span class="label">{item.label}</span>
            <span class="hint">{item.hint ?? ''}</span>
          </button>
          {#if listed === item.label}
            <div class="entries">
              {#each item.entries as entry (entry.id)}
                <button
                  role="menuitem"
                  class="row"
                  class:active={entry.active}
                  data-example={entry.id}
                  onclick={() => {
                    item.run(entry.id)
                    toggle(false)
                  }}
                >
                  <span class="mark">
                    {#if entry.active}
                      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"
                        ><path d="M20 6L9 17l-5-5" /></svg
                      >
                    {/if}
                  </span>
                  <span class="label">{entry.label}</span>
                </button>
              {/each}
            </div>
          {/if}
        {:else}
          <button
            role={item.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={item.kind === 'check' ? item.checked : undefined}
            class="row"
            data-menu-item={item.label}
            onclick={() => {
              item.run()
              // a switch stays open, to be flipped again
              if (item.kind === 'action') toggle(false)
            }}
          >
            <span class="mark">
              {#if item.kind === 'check'}
                <!-- feather: square, and check -->
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  {#if item.checked}<path d="M17 8.5l-7 7-3-3" />{/if}
                </svg>
              {/if}
            </span>
            <span class="label">{item.label}</span>
            <span class="hint">{item.hint ?? ''}</span>
          </button>
        {/if}
      {/each}
    </div>
  {/if}
  <div class="buttons">
    <!-- from the right: the menu, play and stop, add, remove -->
    <button
      class="round"
      class:on={which === 'main'}
      data-action="menu"
      title="Menu"
      aria-expanded={which === 'main'}
      onclick={() => toggle(which !== 'main', 'main')}
    >
      <svg viewBox="0 0 24 24"><path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z" /></svg>
    </button>
    {#if playing}
      <button class="round" data-action="stop" title="Stop (Space)" onclick={onstop}>
        <svg viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" /></svg>
      </button>
    {:else}
      <button class="round" data-action="run" title="Run (Space)" onclick={onrun}>
        <svg viewBox="0 0 24 24"><path d="M 4.5,3.7611978 V 20.190774 L 20.2,12 Z" /></svg>
      </button>
    {/if}
    <button
      class="round"
      class:on={which === 'add'}
      data-action="add-node"
      title="Add a node"
      aria-expanded={which === 'add'}
      disabled={!additions}
      onclick={() => toggle(which !== 'add', 'add')}
    >
      <svg viewBox="0 0 24 24"><path d="M 12,4 V 20 M 3.3,12 H 20.7" /></svg>
    </button>
    {#if selected}
      <button
        class="round"
        data-action="remove-selected"
        title={removeTitle}
        disabled={!removable}
        onclick={onremove}
      >
        <svg viewBox="0 0 24 24"><path d="M 4,4 20,20 M 20,4 4,20" /></svg>
      </button>
    {/if}
  </div>
</div>

<style>
  .hud {
    position: absolute;
    right: 12px;
    bottom: 0;
    z-index: 8;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    transition: opacity 0.4s;
  }
  /* still there for a pointer that comes back: the first move brings it up */
  .faded {
    opacity: 0;
  }
  /* over the layer that catches the click that closes the menu */
  .buttons {
    position: relative;
    display: flex;
    flex-direction: row-reverse;
    gap: 8px;
  }
  .round {
    width: 48px;
    height: 48px;
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 0; /* TODO: round no more, class name became misleading */
    border: none;
    background: var(--button-bg);
    color: var(--button-fg);
    cursor: pointer;
    transition:
      color 0.15s,
      background 0.15s;
  }
  .round:hover:not(:disabled),
  .round.on {
    background: var(--button-bg-hover);
    color: var(--button-fg-hover);
  }
  .round:disabled {
    opacity: 0.3;
    cursor: default;
  }
  svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .away {
    position: fixed;
    inset: 0;
    background: none;
    border: none;
    padding: 0;
    cursor: default;
  }
  .menu {
    position: relative;
    min-width: 208px;
    max-height: calc(100vh - 80px);
    overflow-y: auto;
    padding: 8px 4px;
    border: 1px solid var(--menu-rule);
    border-radius: 8px;
    background: var(--menu-bg);
    backdrop-filter: blur(6px);
    font-size: 13px;
  }
  .row {
    font: inherit;
    letter-spacing: inherit;
    width: 100%;
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 5px 8px;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .row:hover {
    background: var(--row-hover);
  }
  .row.active {
    color: var(--row-active);
  }
  .mark {
    width: 16px;
    height: 16px;
    display: grid;
    place-items: center;
  }
  .icon {
    width: 16px;
    height: 16px;
    stroke-width: 2;
  }
  .label {
    flex: 1;
  }
  .hint {
    color: var(--text-dim);
    font-size: 11px;
  }
  .entries {
    margin-left: 14px;
    max-height: 40vh;
    overflow-y: auto;
  }
  .heading {
    padding: 6px 8px 2px;
    color: var(--text-dim);
    font-size: 11px;
  }
  hr {
    border: none;
    border-top: 1px solid var(--menu-rule);
    margin: 4px 0;
  }
</style>
