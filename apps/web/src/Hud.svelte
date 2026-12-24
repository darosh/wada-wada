<script lang="ts">
  // The buttons in the corner of the 3D view, and the menu of the hexagon.
  import type { Theme } from '@wada-wada/ui-3d'
  import { tick } from 'svelte'
  import type { MenuItem } from './menu-item.ts'
  import type { Sacrificed } from './hud-fit.ts'

  export type { MenuItem }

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
    /** The buttons that there is room for; the rest are left out. */
    fits: Set<Sacrificed>
    /** Something is selected: there is a button to remove it. */
    selected: boolean
    /** Whether what `B`, `M` and `S` act on is bypassed, muted and soloed, nothing when they can't. */
    bypass?: 'off' | 'on' | 'mixed'
    mute?: 'off' | 'on' | 'mixed'
    solo?: 'off' | 'on' | 'mixed'
    /** The code is shown: the button that hides it sits at the edge of what is left of the view. */
    editing: boolean
    /** Where the view starts: the width of the code while it is shown. */
    left: number
    onbypass: () => void
    onmute: () => void
    onsolo: () => void
    onrun: () => void
    onstop: () => void
    onremove: () => void
    onediting: () => void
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
    fits,
    selected,
    bypass,
    mute,
    solo,
    editing,
    left,
    onbypass,
    onmute,
    onsolo,
    onrun,
    onstop,
    onremove,
    onediting,
    onmenu,
  }: Props = $props()

  /** Which menu is open: that of the hexagon or that of the add button. */
  let which = $state<'main' | 'add'>()
  const open = $derived(which !== undefined)
  const lines = $derived((which === 'add' ? additions : items) ?? [])
  /** The menus that are open, one in each card: its place in the card, and its labels from the top, `View/Nodes`. */
  let trail = $state<{ index: number; path: string }[]>([])
  /** The line that the pointer or the arrows are on. */
  let focus = $state<{ depth: number; index: number }>()

  /** The cards: the menu itself, and to its left the submenus that are open, each in the next. */
  const cards = $derived.by(() => {
    const out: { items: MenuItem[]; parent: string }[] = [{ items: lines, parent: '' }]
    for (const [depth, { index, path }] of trail.entries()) {
      const item = out[depth]?.items[index]
      if (item?.kind !== 'menu' || out[depth].parent + item.label !== path) break
      out.push({ items: item.items, parent: `${path}/` })
    }
    return out
  })

  function toggle(next = !open, menu: 'main' | 'add' = 'main') {
    // the other button, while one menu is open, opens its own
    which = next ? menu : undefined
    trail = []
    focus = undefined
    onmenu(next)
  }

  const selectable = (item?: MenuItem) =>
    !!item &&
    item.kind !== 'rule' &&
    item.kind !== 'heading' &&
    item.kind !== 'info' &&
    !('disabled' in item && item.disabled)

  /** Puts the focus on a line: a menu opens its card, any other line closes the ones that were open beside it. */
  function select(depth: number, index: number) {
    focus = { depth, index }
    const item = cards[depth]?.items[index]
    trail =
      item?.kind === 'menu'
        ? [...trail.slice(0, depth), { index, path: cards[depth].parent + item.label }]
        : trail.slice(0, depth)
  }

  /** Into the card that the focused menu opened, on its first line. */
  function enter(depth: number) {
    const first = cards[depth + 1]?.items.findIndex(selectable)
    if (first !== undefined && first >= 0) select(depth + 1, first)
  }

  /** What a click or Enter does on a line. */
  function activate(depth: number, index: number) {
    const item = cards[depth]?.items[index]
    if (!item || !selectable(item)) return
    if (item.kind === 'menu') {
      select(depth, index)
    } else if (item.kind === 'check') {
      item.run()
    } else if (item.kind === 'action' || item.kind === 'choice') {
      item.run()
      if (!item.keep) {
        toggle(false)
      } else if (item.kind === 'action') {
        // the line may be gone with what it did: stay near it, to do the next
        focus = {
          depth,
          index: Math.max(0, Math.min(index, (cards[depth]?.items.length ?? 1) - 1)),
        }
      }
    }
  }

  function step(direction: 1 | -1) {
    const depth = Math.min(focus?.depth ?? 0, cards.length - 1)
    const items = cards[depth].items
    const from = focus ? focus.index : direction > 0 ? -1 : items.length
    for (let i = 1; i <= items.length; i++) {
      const index = (((from + direction * i) % items.length) + items.length) % items.length
      if (selectable(items[index])) return select(depth, index)
    }
  }

  function pressed(event: KeyboardEvent) {
    if (!open) return
    if (event.key === 'Escape') {
      event.stopPropagation()
      toggle(false)
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter']
    // Enter is the button's own while nothing is selected
    if (!keys.includes(event.key) || (event.key === 'Enter' && !focus)) return
    event.preventDefault()
    event.stopPropagation()
    const depth = focus ? Math.min(focus.depth, cards.length - 1) : 0
    if (event.key === 'ArrowDown') step(1)
    else if (event.key === 'ArrowUp') step(-1)
    else if (event.key === 'ArrowLeft') {
      if (depth > 0) {
        focus = { depth: depth - 1, index: trail[depth - 1].index }
        trail = trail.slice(0, depth - 1)
      }
    } else if (focus && cards[depth].items[focus.index]?.kind === 'menu') {
      // Right and Enter on a menu go into it
      select(depth, focus.index)
      enter(depth)
    } else if (event.key === 'Enter' && focus) activate(depth, focus.index)
  }

  // the line that the arrows came to stays in sight
  $effect(() => {
    if (!focus) return
    void tick().then(() =>
      document.querySelector('.row.focused')?.scrollIntoView({ block: 'nearest' }),
    )
  })

  /** Puts a submenu beside the line that opened it, and on the screen. */
  function place(node: HTMLElement, path?: string) {
    const put = () => {
      const anchor = [...document.querySelectorAll<HTMLElement>('[data-menu-path]')].find(
        (e) => e.dataset.menuPath === path,
      )
      const card = anchor?.closest<HTMLElement>('.menu')
      if (!anchor || !card) return
      const row = anchor.getBoundingClientRect()
      node.style.right = `${innerWidth - card.getBoundingClientRect().left + 4}px`
      // its first line is level with the one that opened it
      node.style.top = `${Math.max(8, Math.min(row.top - 9, innerHeight - node.offsetHeight - 8))}px`
    }
    put()
    // the card is reused for the next submenu, and its lines come after this runs: place it again when its size is known
    const size = new ResizeObserver(put)
    size.observe(node)
    return {
      update(next?: string) {
        path = next
        put()
        void tick().then(put)
      },
      destroy: () => size.disconnect(),
    }
  }
</script>

<svelte:window onkeydowncapture={pressed} />

<!-- the lines of a card; a menu among them opens another card, beside it -->
{#snippet rows(items: MenuItem[], depth: number, parent: string)}
  {#each items as item, i (i)}
    {@const focused = focus?.depth === depth && focus.index === i}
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
      {@const opened = trail[depth]?.path === path}
      <button
        role="menuitem"
        class="row"
        class:focused
        class:opened
        aria-haspopup="menu"
        aria-expanded={opened}
        data-menu-item={item.label}
        data-menu-path={path}
        onpointerenter={() => select(depth, i)}
        onclick={() => activate(depth, i)}
      >
        <span class="mark"></span>
        <span class="label">{item.label}</span>
        <span class="hint">{item.hint ?? ''}</span>
        <span class="mark">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
        </span>
      </button>
    {:else if item.kind === 'choice'}
      <button
        role="menuitemradio"
        aria-checked={item.active}
        class="row"
        class:active={item.active}
        class:focused
        data-menu-item={item.label}
        data-example={item.id}
        onpointerenter={() => select(depth, i)}
        onclick={() => activate(depth, i)}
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
        class:focused
        disabled={item.disabled}
        data-menu-item={item.label}
        onpointerenter={() => select(depth, i)}
        onclick={() => activate(depth, i)}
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
    {#each cards as card, depth (depth)}
      <div
        class="menu"
        class:sub={depth > 0}
        role="menu"
        data-menu={depth === 0 ? '' : undefined}
        data-submenu={depth > 0 ? card.parent : undefined}
        use:place={depth > 0 ? card.parent.slice(0, -1) : undefined}
        onscroll={() => (trail = trail.slice(0, depth))}
      >
        {@render rows(card.items, depth, card.parent)}
      </div>
    {/each}
  {/if}
  <!-- in the top left corner of the view, with no margin -->
  <button
    class="round corner"
    data-action="editor"
    title={editing ? 'Hide the code (Esc)' : 'Show the code (Esc)'}
    style:left="{left}px"
    onclick={onediting}
  >
    <svg viewBox="0 0 24 24">
      <path
        d="M 13.719553,19.134405 20.592894,11.999999 13.719553,4.8655951 M 10.280447,19.134405 3.4071068,11.999999 10.280447,4.8655951"
      />
    </svg>
  </button>
  <div class="buttons">
    <!-- from the right: the menu, play and stop, add, mute, solo, bypass, remove -->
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
    {#if fits.has('add')}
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
    {/if}
    {#if fits.has('mute')}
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
    {/if}
    {#if fits.has('solo')}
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
    {/if}
    {#if fits.has('bypass')}
      <button
        class="round"
        data-action="bypass"
        title="Bypass (B)"
        aria-pressed={bypass === 'mixed' ? 'mixed' : bypass === 'on'}
        disabled={!bypass}
        onclick={onbypass}
      >
        {@render mark(
          bypass,
          'M 12,4.1478443 V 11.38251 M 9.1061392,4.6989224 C 6.1362321,5.8740225 4.1457472,8.7564721 4.1464455,12.001413 4.1472409,16.338032 7.6633883,19.852922 12,19.852156 c 4.336611,7.65e-4 7.852758,-3.514124 7.853554,-7.850743 6.99e-4,-3.2449409 -1.989785,-6.1273905 -4.959692,-7.3024906',
          'm 12,6.622605 v 4.954519 M 10.018196,7 C 7.9843132,7.8047443 6.6211686,9.7787335 6.6216468,12.000968 6.6221915,14.970816 9.0301562,17.37792 12,17.377395 c 2.969843,5.24e-4 5.377807,-2.406579 5.378353,-5.376427 C 17.378831,9.7787335 16.015687,7.8047443 13.981805,7',
        )}
      </button>
    {/if}
    {#if selected && fits.has('remove')}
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
  /* out of the hud's own corner: the top left of the view */
  .corner {
    position: fixed;
    top: 0;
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
  /* the pointer or the arrows are on it; a menu keeps its mark while its card is open */
  .row.focused,
  .row.opened {
    background: var(--row-hover);
  }
  /* beside the line that opened it, put there by `place` */
  .menu.sub {
    position: fixed;
    z-index: 1;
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
