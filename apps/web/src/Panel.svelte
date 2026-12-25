<script lang="ts">
  // The frame of the panels that float over the picture (the scenario, the hotkeys, the agent
  // session): one look, and one place, at the top in the middle. What is in them is theirs.
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import {
    clamp,
    enter,
    fit,
    firstPlace,
    layerOf,
    leave,
    raise,
    recall,
    remember,
    type First,
    type Point,
  } from './panel-places.svelte.ts'

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> {
    title: string
    /** The key of the place where it was left, for the next time. Without one it starts anew. */
    id?: string
    /** Where it starts, when it was not left anywhere: from there, each that is open is 28 px apart. */
    place?: First
    /** Its width, at most. */
    width?: number
    /** The layer that it is in, which changes as it and the others are touched. */
    layer?: number
    /** What is in the header between the title and the close button. */
    actions?: Snippet
    children: Snippet
    onclose: () => void
  }
  let {
    title,
    id,
    place = 'top-center',
    width: wanted = 480,
    layer = $bindable(),
    actions,
    children,
    onclose,
    ...rest
  }: Props = $props()

  const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })
  const widthNow = () => Math.min(wanted, window.innerWidth - 24)
  // the id and the place are those of the start: a panel is not moved to another by a prop
  /* svelte-ignore state_referenced_locally */
  const here = enter()
  const first = (): Point => firstPlace(place, widthNow(), viewport(), here.index)
  /* svelte-ignore state_referenced_locally */
  let at = $state<Point>(clamp(recall(id) ?? first(), widthNow(), viewport()))
  onDestroy(() => leave(here.token))
  const mine = $derived(layerOf(here.token))
  $effect(() => {
    layer = mine
  })
  /** Puts it above the others: when it is pressed on, and by the one that shows it again. */
  export const bringUp = () => raise(here.token)
  // a panel that grows, such as the window of a GUI, is not left over the edge
  $effect(() => {
    const next = fit(
      untrack(() => at),
      widthNow(),
      viewport(),
    )
    if (next.x !== untrack(() => at.x)) at = next
  })

  let from: { pointer: Point; at: Point } | undefined
  const grab = (event: PointerEvent) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button, input, select')) return
    from = { pointer: { x: event.clientX, y: event.clientY }, at }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  const drag = (event: PointerEvent) => {
    if (!from) return
    at = clamp(
      {
        x: from.at.x + event.clientX - from.pointer.x,
        y: from.at.y + event.clientY - from.pointer.y,
      },
      widthNow(),
      viewport(),
    )
  }
  const drop = () => {
    if (from) remember(id, at)
    from = undefined
  }
  const home = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest('button, input, select')) return
    at = first()
    remember(id, at)
  }
</script>

<svelte:window onresize={() => (at = clamp(at, widthNow(), viewport()))} />

<aside
  aria-label={title}
  style:left="{at.x}px"
  style:top="{at.y}px"
  style:width="{widthNow()}px"
  style:z-index={mine}
  onpointerdowncapture={bringUp}
  {...rest}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    onpointerdown={grab}
    onpointermove={drag}
    onpointerup={drop}
    onpointercancel={drop}
    ondblclick={home}
  >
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
    position: fixed;
    display: flex;
    flex-direction: column;
    gap: 8px;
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
    cursor: grab;
    touch-action: none;
    user-select: none;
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
