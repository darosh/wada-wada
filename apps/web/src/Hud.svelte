<script lang="ts">
  // The buttons in the corner of the 3D view, and the menu of the hexagon.
  import type { Theme } from '@wada-wada/ui-3d'

  /** One line of the menu. */
  export type MenuItem =
    | {
        kind: 'check'
        label: string
        hint?: string
        checked: boolean
        disabled?: boolean
        run: () => void
      }
    | { kind: 'action'; label: string; hint?: string; disabled?: boolean; run: () => void }
    | { kind: 'rule' }
    | { kind: 'heading'; label: string }
    /** Says what a key or a gesture does, where there is nothing to click. */
    | { kind: 'info'; label: string; hint: string }
    /** One of several, with a mark on the one that is on. The menu closes, unless `keep`. */
    | {
        kind: 'choice'
        label: string
        /** Tells the tests and the address which one it is. */
        id?: string
        active: boolean
        keep?: boolean
        run: () => void
      }
    /** Opens in place, and its lines can be menus too. */
    | { kind: 'menu'; label: string; hint?: string; items: MenuItem[] }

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
    /** Whether what `M` and `S` act on is muted and soloed, nothing when they can't. */
    mute?: 'off' | 'on' | 'mixed'
    solo?: 'off' | 'on' | 'mixed'
    onmute: () => void
    onsolo: () => void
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
    mute,
    solo,
    onmute,
    onsolo,
    onrun,
    onstop,
    onremove,
    onmenu,
  }: Props = $props()

  /** Which menu is open: that of the hexagon or that of the add button. */
  let which = $state<'main' | 'add'>()
  const open = $derived(which !== undefined)
  const lines = $derived((which === 'add' ? additions : items) ?? [])
  /** The menus that are open, by their labels from the top: `View/Nodes`. */
  let opened = $state<string[]>([])

  function toggle(next = !open, menu: 'main' | 'add' = 'main') {
    // the other button, while one menu is open, opens its own
    which = next ? menu : undefined
    if (!next) opened = []
    onmenu(next)
  }

  /** The menus of the top level take turns, the ones in them do not. */
  const flip = (path: string) =>
    (opened = opened.includes(path)
      ? opened.filter((p) => p !== path && !p.startsWith(`${path}/`))
      : path.includes('/')
        ? [...opened, path]
        : [path])

  function pressed(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.stopPropagation()
      toggle(false)
    }
  }
</script>

<svelte:window onkeydowncapture={pressed} />

<!-- the lines of a menu, and under the ones that are open, the lines of theirs -->
{#snippet rows(items: MenuItem[], parent: string)}
  {#each items as item, i (i)}
    {#if item.kind === 'rule'}
      <hr />
    {:else if item.kind === 'heading'}
      <div class="heading">{item.label}</div>
    {:else if item.kind === 'info'}
      <div class="row info">
        <span class="mark"></span>
        <span class="label">{item.label}</span>
        <span class="hint">{item.hint}</span>
      </div>
    {:else if item.kind === 'menu'}
      {@const path = parent + item.label}
      <button
        role="menuitem"
        class="row"
        aria-expanded={opened.includes(path)}
        data-menu-item={item.label}
        data-menu-path={path}
        onclick={() => flip(path)}
      >
        <span class="mark">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={opened.includes(path) ? 'M6 9l6 6 6-6' : 'M9 18l6-6-6-6'} />
          </svg>
        </span>
        <span class="label">{item.label}</span>
        <span class="hint">{item.hint ?? ''}</span>
      </button>
      {#if opened.includes(path)}
        <div class="entries" class:top={!parent}>{@render rows(item.items, `${path}/`)}</div>
      {/if}
    {:else if item.kind === 'choice'}
      <button
        role="menuitemradio"
        aria-checked={item.active}
        class="row"
        class:active={item.active}
        data-menu-item={item.label}
        data-example={item.id}
        onclick={() => {
          item.run()
          if (!item.keep) toggle(false)
        }}
      >
        <span class="mark">
          {#if item.active}
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6L9 17l-5-5" />
            </svg>
          {/if}
        </span>
        <span class="label">{item.label}</span>
      </button>
    {:else}
      <button
        role={item.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={item.kind === 'check' ? item.checked : undefined}
        class="row"
        disabled={item.disabled}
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
{/snippet}

<!-- a big letter while off; a small one in a square when on, and in half of one when partly -->
{#snippet mark(state: Props['mute'], big: string, small: string)}
  <svg viewBox="0 0 24 24">
    {#if state === 'on'}
      <path d="M 2.5,2.5 h 19 v 19 h -19 z" />
    {:else if state === 'mixed'}
      <path
        d="M 17.067,2.5 H 21.5 V 7 M 21.5,17 v 4.5 h -4.433 M 6.933,21.5 H 2.5 V 17 M 2.5,7 V 2.5 h 4.433"
      />
    {/if}
    <path d={state === 'on' || state === 'mixed' ? small : big} />
  </svg>
{/snippet}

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
      {@render rows(lines, '')}
    </div>
  {/if}
  <div class="buttons">
    <!-- from the right: the menu, play and stop, add, solo, mute, remove -->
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
    <button
      class="round"
      data-action="solo"
      title="Solo (S)"
      aria-pressed={solo === 'mixed' ? 'mixed' : solo === 'on'}
      disabled={!solo}
      onclick={onsolo}
    >
      {@render mark(
        solo,
        'M 7.975,15.927 c 0,2.169 1.802,3.927 4.025,3.927 2.223,0 4.025,-1.758 4.025,-3.927 C 16.025,13.758 14.223,12 12,12 9.777,12 7.975,10.242 7.975,8.073 7.975,5.905 9.777,4.146 12,4.146 c 2.223,0 4.025,1.758 4.025,3.927',
        'M 9.25,14.75 c 0,1.519 1.231,2.75 2.75,2.75 1.519,0 2.75,-1.231 2.75,-2.75 C 14.75,13.231 13.519,12 12,12 10.481,12 9.25,10.769 9.25,9.25 9.25,7.731 10.481,6.5 12,6.5 c 1.519,0 2.75,1.231 2.75,2.75',
      )}
    </button>
    <button
      class="round"
      data-action="mute"
      title="Mute (M)"
      aria-pressed={mute === 'mixed' ? 'mixed' : mute === 'on'}
      disabled={!mute}
      onclick={onmute}
    >
      {@render mark(mute, 'M 4.5,19.5 V 4.5 L 12,12 19.5,4.5 v 15', 'M 7,17 V 7 l 5,5 5,-5 v 10')}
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
    box-sizing: border-box;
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
  .row:disabled,
  .info {
    cursor: default;
  }
  /* the hint keeps its colour: it is what the line is for when it can't be clicked */
  .row:disabled > :not(.hint),
  .info > :not(.hint) {
    opacity: 0.45;
  }
  .row:disabled:hover,
  .info:hover {
    background: none;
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
    white-space: nowrap;
    color: var(--text-dim);
    font-size: 11px;
  }
  /* the box of a checkbox starts where the text of the menu above it does: 8px of padding, the mark and the gap */
  .entries.top {
    padding-left: 24px;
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
