<script lang="ts">
  // The window of a module: a bar for its state, and its GUI, if it has one. The GUI is made in
  // the frame of the sandbox, where its node is, so the window has an empty body for it, and the
  // frame is put over the body.
  import { onMount, untrack } from 'svelte'
  import Panel from './Panel.svelte'
  import type { Session } from './session.svelte.ts'

  let {
    session,
    node,
    onsave,
  }: {
    session: Session
    node: string
    onsave: (node: string, state: unknown) => boolean
  } = $props()

  /** What the window has before the frame says how big the GUI is. */
  const WAITING = { width: 240, height: 64 }
  /** The padding and border of a panel, on each side of the body, and its header and gap. */
  const SIDES = 18
  const TOP = 56

  const size = $derived(session.guiSize ?? WAITING)
  const width = $derived(Math.min(size.width, window.innerWidth - SIDES - 24))
  const height = $derived(Math.min(size.height, window.innerHeight - TOP - 48))

  /** A module that the code makes by itself, and so has a state to write there. */
  const keeps = $derived(!!session.graph.nodes.find((n) => n.id === node)?.wam)
  let said = $state('')
  let timer: ReturnType<typeof setTimeout> | undefined
  const say = (text: string) => {
    said = text
    clearTimeout(timer)
    timer = setTimeout(() => (said = ''), 2500)
  }
  /** Writes the state as it is now in the call that makes the module, which it starts from. */
  async function save() {
    const state = await session.stateOf(node)
    if (state === undefined) return say('the module gives no state')
    say(onsave(node, state) ? 'saved in the code' : 'could not write it in the code')
  }

  let slot: HTMLElement | undefined = $state()
  let panel: { bringUp: () => void } | undefined = $state()
  let layer = $state<number>()

  // a click on the module again, and a press in the frame, which the page does not hear: it is on top
  $effect(() => {
    // only a click on the module: raising changes the order, which is not to raise it again
    if (session.guiTouched) untrack(() => panel?.bringUp())
  })
  const pressed = () => {
    const now = document.activeElement
    if (now instanceof HTMLIFrameElement && now.title === 'wada-wada sandbox') panel?.bringUp()
  }

  // the frame is over the body, wherever the panel is dragged to, and as it is made smaller or larger
  onMount(() => {
    let frame = 0
    let last = ''
    const follow = () => {
      if (slot && session.guiSize) {
        const { left, top, width, height } = slot.getBoundingClientRect()
        const now = `${left},${top},${width},${height},${layer}`
        if (now !== last) {
          last = now
          session.placeGui({ x: left, y: top, width, height, layer: (layer ?? 11) + 1 })
        }
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      cancelAnimationFrame(frame)
      session.placeGui(undefined)
    }
  })
</script>

<svelte:window onblur={pressed} />

<Panel
  bind:this={panel}
  bind:layer
  id="wam-window"
  title={node}
  width={width + SIDES}
  onclose={() => session.closeGui()}
  data-wam-window
>
  {#snippet actions()}
    {#if keeps}
      <span class="bar" data-wam-bar>
        <span role="status">{said}</span>
        <button type="button" data-action="save-state" onclick={save}>Save</button>
      </span>
    {/if}
  {/snippet}
  {#if !session.guiNone}
    <div
      class="slot"
      data-wam-slot
      bind:this={slot}
      style:width="{width}px"
      style:height="{height}px"
    >
      {#if session.guiWhy}<p>No GUI: {session.guiWhy}</p>{/if}
    </div>
  {/if}
</Panel>

<style>
  .bar {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 10px;
    font-size: 12px;
  }
  .bar button {
    padding: 2px 10px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .bar button:hover {
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
  .bar span {
    opacity: 0.7;
  }
  .slot {
    box-sizing: border-box;
    min-width: 0;
  }
  p {
    margin: 0;
    padding: 8px;
    opacity: 0.7;
  }
</style>
