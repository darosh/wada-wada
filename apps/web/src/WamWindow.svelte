<script lang="ts">
  // The window of the GUI of a module. The GUI is made in the frame of the sandbox, where its
  // node is, so the window is a panel with an empty body, and the frame is put over the body.
  import { onMount } from 'svelte'
  import Panel from './Panel.svelte'
  import type { Session } from './session.svelte.ts'

  let { session, node }: { session: Session; node: string } = $props()

  /** What the window has before the frame says how big the GUI is. */
  const WAITING = { width: 240, height: 64 }
  /** The padding and border of a panel, on each side of the body, and its header and gap. */
  const SIDES = 18
  const TOP = 56

  const size = $derived(session.guiSize ?? WAITING)
  const width = $derived(Math.min(size.width, window.innerWidth - SIDES - 24))
  const height = $derived(Math.min(size.height, window.innerHeight - TOP - 48))

  let slot: HTMLElement | undefined = $state()

  // the frame is over the body, wherever the panel is dragged to, and as it is made smaller or larger
  onMount(() => {
    let frame = 0
    let last = ''
    const follow = () => {
      if (slot && session.guiSize) {
        const { left, top, width, height } = slot.getBoundingClientRect()
        const now = `${left},${top},${width},${height}`
        if (now !== last) {
          last = now
          session.placeGui({ x: left, y: top, width, height })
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

<Panel
  id="wam-window"
  title={node}
  width={width + SIDES}
  onclose={() => session.closeGui()}
  data-wam-window
>
  <div
    class="slot"
    data-wam-slot
    bind:this={slot}
    style:width="{width}px"
    style:height="{height}px"
  >
    {#if session.guiWhy}<p>No GUI: {session.guiWhy}</p>{/if}
  </div>
</Panel>

<style>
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
