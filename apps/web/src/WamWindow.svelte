<script lang="ts">
  // The window of a module: a bar for its state, and its GUI, if it has one. The GUI is made in
  // the frame of the sandbox, where its node is, so the window has an empty body for it, and the
  // frame is put over the body.
  import { onMount, untrack } from 'svelte'
  import Panel from './Panel.svelte'
  import SplitButton from './SplitButton.svelte'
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
  /** As narrow as the table of the information is. */
  const INFO_WIDTH = 360
  /** As wide as the bar is: the name, the parts, Info, Save and Close, so that a small GUI does not crowd them. */
  const MIN_WIDTH = 400

  const size = $derived(session.guiSize ?? WAITING)
  const width = $derived(Math.min(size.width, window.innerWidth - SIDES - 24))
  /** The width of the window: that of the GUI, and enough for the table when it is shown. */
  const shownWidth = $derived(
    Math.max(width, session.guiInfo ? Math.max(MIN_WIDTH, INFO_WIDTH) : MIN_WIDTH),
  )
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

  /** What the module says of itself, under its GUI. Whether it is shown is the same for every module. */
  let info = $state.raw<[string, string][]>([])
  $effect(() => {
    if (!session.guiInfo) return
    let current = true
    void session.infoOf(node).then((rows) => current && (info = rows))
    return () => (current = false)
  })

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
    if (now instanceof HTMLIFrameElement && 'wadaSandbox' in now.dataset) panel?.bringUp()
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
      } else if (!slot && last !== 'away') {
        // the information is in the place of the GUI: the frame is out of sight
        last = 'away'
        session.placeGui(undefined)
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
  width={shownWidth + SIDES}
  onclose={() => session.closeGui()}
  data-wam-window
>
  {#snippet actions()}
    <span class="bar" data-wam-bar>
      <span role="status">{said}</span>
      {#if session.guiParts}
        <SplitButton
          label="Shown"
          items={session.guiParts}
          exclusive={session.guiExclusive}
          onchange={(part, on) => {
            // a part is chosen to be seen: the table gives way to it
            session.guiInfo = false
            session.setGuiPart(part, on)
          }}
        />
      {/if}
      <button
        type="button"
        data-action="info"
        aria-pressed={session.guiInfo}
        onclick={() => (session.guiInfo = !session.guiInfo)}
      >
        Info
      </button>
      {#if keeps}
        <button type="button" data-action="save-state" onclick={save}>Save</button>
      {/if}
    </span>
  {/snippet}
  {#if session.guiInfo}
    <!-- in the place of the GUI, as tall as the table is: the window grows and shrinks with it -->
    <div class="info" data-wam-info style:width="{shownWidth}px">
      <table>
        <tbody>
          {#each info as [name, value] (name)}
            <tr>
              <th scope="row">{name}</th>
              <td>{value}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if !session.guiNone}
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
  .bar button[aria-pressed='true'] {
    background: color-mix(in srgb, currentColor 22%, transparent);
  }
  .bar button:hover {
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
  .bar span {
    opacity: 0.7;
  }
  .info {
    box-sizing: border-box;
    min-width: 0;
    max-height: calc(100vh - 160px);
    overflow: auto;
    padding: 0 4px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  tr + tr > * {
    border-top: 1px solid var(--menu-rule);
  }
  th {
    width: 28%;
    padding: 4px 12px 4px 0;
    color: var(--text-dim);
    font-weight: normal;
    text-align: left;
    text-transform: uppercase;
    font-size: 11px;
    vertical-align: top;
  }
  td {
    padding: 4px 0;
    overflow-wrap: anywhere;
  }
  .slot {
    box-sizing: border-box;
    min-width: 0;
    /* in the middle of a window that is wider than it */
    margin: 0 auto;
  }
  p {
    margin: 0;
    padding: 8px;
    opacity: 0.7;
  }
</style>
