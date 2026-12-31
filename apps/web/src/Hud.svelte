<script lang="ts">
  // The buttons in the corner of the 3D view, and the menu of the hexagon.
  import { PANEL, type Theme } from '@wada-wada/ui-3d'
  import { tick, untrack } from 'svelte'
  import { hotkey } from './hotkeys.ts'
  import { pinTooltip } from './tooltip.ts'
  import type { MenuItem } from './menu-item.ts'
  import type { Attachment } from 'svelte/attachments'
  import type { Sacrificed } from './hud-fit.ts'

  // The shapes of the refresh button, from resources/hud-icons.svg: a circle with an arrow, a
  // warning triangle with an arrow, a play with an arrow, and an octagon with a bar.
  /** How long the turn of an icon takes, in ms. */
  const TURN = 600
  const REFRESH =
    'M 8.38135,1.9410753 12.156693,3.876738 10.221029,7.6520803 M 9.106139,4.6989224 C 6.136232,5.8740225 4.145747,8.7564721 4.146446,12.001413 4.147241,16.338032 7.663388,19.852922 12,19.852156 c 4.336611,7.65e-4 7.852758,-3.514124 7.853554,-7.850743 6.99e-4,-3.2449409 -1.989785,-6.1273905 -4.959692,-7.3024906'
  const APPLY =
    'M 12.134405,15.603774 H 4.865595 L 12,4 19.134405,15.603774 m -6.9734,-3.026368 2.9734,3.026368 -3.026367,2.973398'
  const ERROR =
    'M 15.764944,12.000001 H 8.2350573 m 0.5987599,7.358043 -4.2755702,-4.393951 0.083708,-6.1302758 4.3939502,-4.2755697 6.1302764,0.083708 4.27557,4.3939505 -0.08371,6.130276 -4.39395,4.27557 z'
  const RESTART =
    'M 13.4889,14.739485 7.322211,18.587542 7.231921,4.9662665 19.427541,11.033734 m -7.518208,1.124169 4.124702,0.993403 -0.993403,4.124699'

  /** The size of a floor button, and the room around the two. */
  const FLOOR_BUTTON = 36
  const FLOOR_GAP = 4
  const FLOOR_CLEAR = 8

  /** The pen, and the pen struck out. */
  const PEN =
    'M 18.836168,7.9424103 8.7734025,17.675896 5.2265975,18.324104 5.9924065,14.80082 16.055172,5.0673343 Z'
  const PEN_OFF = `M 4.5,4.5 19.5,19.5 ${PEN}`

  interface Props {
    /** The buttons take their colours from it. */
    theme: Theme
    playing: boolean
    /** The pen is on: edits of values in the graph are written into the code. */
    pen: boolean
    /**
     * What the refresh button says, by its shape: `idle` is in step (a circle, as inactive as a
     * button that is off), `busy` is a change on its way in, `apply` asks for the typed code to be
     * applied (a warning triangle), `restart` for a run to hear what is pending (a play), and `broken`
     * is code that does not parse (an octagon, which can't be pressed).
     */
    sync: 'idle' | 'busy' | 'apply' | 'restart' | 'broken'
    /** What the refresh button does now, with its key. */
    syncTip: string
    /** Counts of what the buttons show with a move: a change put in place, a run made by an edit, an edit refused. */
    updates: number
    restarts: number
    refusals: number
    /** The user is not doing anything: it fades out. */
    faded: boolean
    items: MenuItem[]
    /** The lines of the menu of the add button, or none when nothing can be added now. */
    additions?: MenuItem[]
    /** Why a node cannot be removed, or empty when it can, or `undefined` when none is selected. */
    removable: boolean
    /** The buttons that there is room for; the rest are left out. */
    fits: Set<Sacrificed>
    /** Something is selected: there is a button to remove it. */
    selected: boolean
    /** Whether what `B`, `M` and `S` act on is bypassed, muted and soloed, nothing when they can't. */
    bypass?: 'off' | 'on' | 'mixed'
    mute?: 'off' | 'on' | 'mixed'
    solo?: 'off' | 'on' | 'mixed'
    /** Where the view starts: the width of the code while it is shown. */
    left: number
    onbypass: () => void
    onmute: () => void
    onsolo: () => void
    onrun: () => void
    onstop: () => void
    /** Applies what was typed, runs again what waits, or runs again. */
    onrefresh: () => void
    onremove: () => void
    /** The selected nodes go a floor up (1) or down (-1). */
    onfloor: (by: 1 | -1) => void
    /** How far down the facts of the node are at the right, or 0 when they are not shown, and how high the view is. */
    top: number
    height: number
    onediting: () => void
    onpen: () => void
    /** The menu is open, or was closed: the hud stays while it is open. */
    onmenu: (open: boolean) => void
  }
  let {
    theme,
    playing,
    pen,
    sync,
    syncTip,
    updates,
    restarts,
    refusals,
    faded,
    items,
    additions,
    removable,
    fits,
    selected,
    bypass,
    mute,
    solo,
    left,
    onbypass,
    onmute,
    onsolo,
    onrun,
    onstop,
    onrefresh,
    onremove,
    onfloor,
    top,
    height,
    onediting,
    onpen,
    onmenu,
  }: Props = $props()

  // A change of the code that was put in place needs nothing of the user: the button shows the
  // triangle, bright, for a moment, and a burst of them, as a slider makes, keeps it until it is over.
  let changed = $state(false)
  /** A run that starts over what plays: the run/stop button shows play, turning once, on the way to stop. */
  let playShown = $state(false)
  let playTimer: ReturnType<typeof setTimeout> | undefined
  /** The editor button was clicked: no highlight until the pointer has left, as the button moves away from it. */
  let clicked = $state(false)
  let shaking = $state(false)
  let changedTimer: ReturnType<typeof setTimeout> | undefined
  let seen = {
    updates: untrack(() => updates),
    restarts: untrack(() => restarts),
    refusals: untrack(() => refusals),
  }
  $effect(() => {
    if (updates === seen.updates) return
    seen.updates = updates
    changed = true
    clearTimeout(changedTimer)
    changedTimer = setTimeout(() => (changed = false), 700)
  })
  $effect(() => {
    if (restarts === seen.restarts) return
    seen.restarts = restarts
    clearTimeout(playTimer)
    playShown = false
    // the turn is a movement: not for those who ask for none
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    void tick().then(() => {
      playShown = true
      playTimer = setTimeout(() => (playShown = false), TURN)
    })
  })

  // What waits, or is wrong, is said beside the button until it is dealt with.
  let refreshButton: HTMLButtonElement | undefined = $state()
  $effect(() => {
    void syncTip
    pinTooltip(
      sync === 'apply' || sync === 'restart' || sync === 'broken' ? refreshButton : undefined,
    )
  })
  $effect(() => {
    if (refusals === seen.refusals) return
    seen.refusals = refusals
    shaking = false
    void tick().then(() => (shaking = true))
  })

  /** Where the panel of the tilt and the floors starts, from the top of the view. */
  const panelTop = $derived(height * (1 - PANEL.height) - PANEL.bottom)
  /** The floor buttons are above it, when both fit between it and what is at the top. They move the selected nodes: with none selected they are not there. */
  const floorButtons = $derived(panelTop - top >= 2 * FLOOR_BUTTON + FLOOR_GAP + FLOOR_CLEAR)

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
  const place =
    (path?: string): Attachment<HTMLElement> =>
    (node) => {
      const put = () => {
        if (path === undefined) {
          // the menu of the add button sits above it, its right edge level with the button's
          const button = document.querySelector<HTMLElement>('[data-action="add-node"]')
          const hud = node.parentElement
          const shift =
            which === 'add' && button && hud
              ? hud.getBoundingClientRect().right - button.getBoundingClientRect().right
              : 0
          node.style.marginRight = `${Math.max(0, shift)}px`
          return
        }
        const anchor = [...document.querySelectorAll<HTMLElement>('[data-menu-path]')].find(
          (e) => e.dataset.menuPath === path,
        )
        const card = anchor?.closest<HTMLElement>('.menu')
        if (!anchor || !card) return
        const row = anchor.getBoundingClientRect()
        const edge = card.getBoundingClientRect()
        // the submenus of the add menu go to the right of their card, kept on the screen
        if (which === 'add') {
          node.style.right = 'auto'
          node.style.left = `${Math.max(8, Math.min(edge.right + 4, innerWidth - node.offsetWidth - 8))}px`
        } else {
          node.style.left = 'auto'
          node.style.right = `${innerWidth - edge.left + 4}px`
        }
        // its first line is level with the one that opened it
        node.style.top = `${Math.max(8, Math.min(row.top - 9, innerHeight - node.offsetHeight - 8))}px`
      }
      put()
      // the card is reused for the next submenu, and its lines come after this runs: place it again when its size is known
      void tick().then(put)
      const size = new ResizeObserver(put)
      size.observe(node)
      return () => size.disconnect()
    }
</script>

<svelte:window onkeydowncapture={pressed} />

<!-- the lines of a card; a menu among them opens another card, beside it -->
{#snippet rows(items: MenuItem[], depth: number, parent: string)}
  {#each items as item, i (i)}
    {const focused = $derived(focus?.depth === depth && focus.index === i)}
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
      {const path = $derived(parent + item.label)}
      {const opened = $derived(trail[depth]?.path === path)}
      <button
        role="menuitem"
        class={['row', { focused, opened }]}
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
        class={['row', { active: item.active, focused }]}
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
        class={['row', { focused }]}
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
  class={['hud', { faded: faded && !open, open }]}
  style:--button-fg="color-mix(in srgb, {theme.text} 40%, transparent)"
  style:--button-fg-hover={theme.selected}
  style:--button-bg="transparent"
  style:--button-bg-hover="color-mix(in srgb, {theme.grid} 60%, transparent)"
>
  {#if open}
    <!-- a click anywhere else closes it -->
    <button
      class="away"
      aria-label="Close the menu"
      tabindex="-1"
      onclick={() => toggle(false)}
    ></button>
    {#each cards as card, depth (depth)}
      <div
        class={['menu', { sub: depth > 0 }]}
        role="menu"
        data-menu={depth === 0 ? '' : undefined}
        data-submenu={depth > 0 ? card.parent : undefined}
        {@attach place(depth > 0 ? card.parent.slice(0, -1) : undefined)}
        onscroll={() => (trail = trail.slice(0, depth))}
      >
        {@render rows(card.items, depth, card.parent)}
      </div>
    {/each}
  {/if}
  <!-- in the top left corner of the view, with no margin -->
  <button
    class={['round corner', { clicked }]}
    data-action="editor"
    title="Editor (Esc)"
    data-tip-side="right"
    style:left="{left}px"
    onclick={() => {
      clicked = true
      onediting()
    }}
    onpointerleave={() => (clicked = false)}
  >
    <svg viewBox="0 0 24 24">
      <path
        d="M 13.719553,19.134405 20.592894,11.999999 13.719553,4.8655951 M 10.280447,19.134405 3.4071068,11.999999 10.280447,4.8655951"
      />
    </svg>
  </button>
  <button
    class={['round corner pen', { off: !pen }]}
    data-action="pen"
    data-tip-side="right"
    style:left="{left}px"
    title={pen ? 'Parameter editing is on' : 'Parameter editing is off'}
    aria-label={pen ? 'Parameter editing is on' : 'Parameter editing is off'}
    aria-pressed={pen}
    onclick={onpen}
  >
    <svg viewBox="0 0 24 24"><path d={pen ? PEN : PEN_OFF} /></svg>
  </button>
  <button
    class={[
      'round corner refresh',
      {
        spin: sync === 'busy',
        shake: shaking,
        inactive: sync === 'idle' && !changed,
        changed: sync === 'idle' && changed,
        broken: sync === 'broken',
      },
    ]}
    bind:this={refreshButton}
    data-action="refresh"
    data-tip-side="right"
    style:left="{left}px"
    data-sync={sync}
    title={syncTip}
    aria-label={syncTip}
    disabled={sync === 'busy' || sync === 'broken'}
    onclick={onrefresh}
    onanimationend={() => (shaking = false)}
  >
    <svg viewBox="0 0 24 24">
      {#if sync === 'apply' || (sync === 'idle' && changed)}
        <path d={APPLY} />
      {:else if sync === 'broken'}
        <path d={ERROR} />
      {:else if sync === 'restart'}
        <path d={RESTART} />
      {:else}
        <path d={REFRESH} />
      {/if}
    </svg>
  </button>
  {#if floorButtons && selected}
    <!-- over the panel of the tilt and the floors, -->
    <div
      class="floors"
      style:bottom="{PANEL.bottom + PANEL.height * height + FLOOR_CLEAR}px"
      style:width="{40}px"
    >
      <button
        class="round"
        data-action="floor-up"
        data-tip-side="left"
        title="Floor up ({hotkey('+')})"
        onclick={() => onfloor(1)}
      >
        <svg viewBox="0 0 24 24"><path d="M 6,14 12,8 18,14" /></svg>
      </button>
      <button
        class="round"
        data-action="floor-down"
        data-tip-side="left"
        title="Floor down ({hotkey('-')})"
        onclick={() => onfloor(-1)}
      >
        <svg viewBox="0 0 24 24"><path d="M 6,10 12,16 18,10" /></svg>
      </button>
    </div>
  {/if}
  <div class="buttons">
    <!-- from the right: the menu, play and stop, mute, solo, bypass, add, remove -->
    <button
      class={['round', { on: which === 'main' }]}
      data-action="menu"
      title="Menu"
      aria-expanded={which === 'main'}
      onclick={() => toggle(which !== 'main', 'main')}
    >
      <svg viewBox="0 0 24 24"><path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z" /></svg>
    </button>
    <button
      class={['round', { restarting: playShown }]}
      data-action={playing ? 'stop' : 'run'}
      title={`${playing ? 'Stop' : 'Run'} (${hotkey('Space', 'Shift+Enter')})`}
      onclick={playing ? onstop : onrun}
    >
      {#if !playing || playShown}
        <svg viewBox="0 0 24 24"><path d="M 4.5,3.7611978 V 20.190774 L 20.2,12 Z" /></svg>
      {:else}
        <svg viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" /></svg>
      {/if}
    </button>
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
    {#if fits.has('add')}
      <button
        class={['round', { on: which === 'add' }]}
        data-action="add-node"
        title="Add node"
        aria-expanded={which === 'add'}
        disabled={!additions}
        onclick={() => toggle(which !== 'add', 'add')}
      >
        <svg viewBox="0 0 24 24"><path d="M 12,4 V 20 M 3.3,12 H 20.7" /></svg>
      </button>
    {/if}
    {#if selected && fits.has('remove')}
      <button
        class="round"
        data-action="remove-selected"
        title="Delete (Del)"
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
  /* its menu is over everything: the loading, the panels and the frames of their GUIs (11 to 38) */
  .hud.open {
    z-index: 40;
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
  /* at the right edge of the view, as wide as the upper half of the panel; the hud fades it */
  .floors {
    position: fixed;
    right: 0;
    display: flex;
    flex-direction: column;
  }
  .floors .round {
    width: 100%;
    height: 36px;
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
  /* no highlight that lingers after a click: the button moves with the panel, away from the pointer */
  .corner.clicked,
  .corner.clicked:hover {
    background: var(--button-bg);
    color: var(--button-fg);
    transition: none;
  }
  .round:disabled {
    opacity: 0.3;
    cursor: default;
  }
  /* in step it looks as inactive as a button that is off, and still restarts; the octagon of code that does not parse can't be clicked */
  .refresh {
    transition:
      color 0.15s,
      background 0.15s,
      opacity 0.15s;
  }
  .refresh.inactive {
    opacity: 0.3;
  }
  .refresh.broken:disabled {
    opacity: 1;
  }
  .refresh.spin svg {
    animation: spin 0.8s linear infinite;
  }
  .refresh.shake {
    animation: shake 0.3s ease-in-out;
  }
  /* a run that starts over: the play turns once on its way to the stop, in the colour of a button that is on */
  .round.restarting svg,
  .refresh.changed svg {
    animation: turn 0.6s ease-in-out;
  }
  .corner.pen {
    top: 56px;
  }
  .corner.refresh {
    top: 112px;
  }
  @keyframes spin {
    to {
      transform: rotate(-360deg);
    }
  }
  @keyframes shake {
    25% {
      transform: translateX(-3px);
    }
    75% {
      transform: translateX(3px);
    }
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  /* the tooltip says the same */
  @media (prefers-reduced-motion: reduce) {
    .refresh.spin svg,
    .refresh.shake,
    .round.restarting svg,
    .refresh.changed svg {
      animation: none;
    }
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
