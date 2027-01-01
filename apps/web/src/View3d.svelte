<script lang="ts" module>
  import type { View } from '@wada-wada/ui-3d'

  /** Where the camera was when the view before this one was taken down: the view that starts puts it back. */
  let carried: ReturnType<View['pose']>
</script>

<script lang="ts">
  // The 3D view of the graph, filling its place.
  import type { NodeCell, NodeLive, Primitive } from '@wada-wada/graph'
  import { createView, type ViewState } from '@wada-wada/ui-3d'
  import { onMount, untrack } from 'svelte'

  interface Props {
    show: ViewState
    /** The view smooths its edges; it is read when the view starts. */
    antialias: boolean
    /** What the nodes are doing now, by id. */
    live: Record<string, NodeLive>
    onselect: (id: string | undefined, add: boolean) => void
    /** The user dropped a node: the cell of every node. */
    onmove: (cells: Record<string, NodeCell>) => void
    /** A value of a node is being chosen. */
    onpreview: (node: string, param: string, value: number) => void
    /** The boxes are being laid out. */
    onbuilding: (on: boolean) => void
    /** A value of a node was chosen. */
    onedit: (node: string, param: string, value: number) => void
    /** A property of a node was chosen. */
    onprop: (node: string, prop: string, value: Primitive) => void
    /** A key of a keyboard went down, and came up. */
    onplay: (node: string, note: number) => void
    onrelease: (node: string, note: number) => void
    /** A cable was drawn from a node to another, or to a parameter of it. */
    onconnect: (
      from: string,
      to: string,
      param?: string,
      ports?: { from?: string; to?: string },
    ) => void
    /** A clip was clicked, to start or stop it. */
    onclip: (node: string) => void
    ontransport: (node: string) => void
    /** A node was clicked on its disc. */
    onopen: (node: string) => void
    /** There is no 3D view to be had, for instance without WebGL. */
    onfail: (error: Error) => void
  }
  let {
    show,
    antialias,
    live,
    onselect,
    onmove,
    onpreview,
    onbuilding,
    onedit,
    onprop,
    onplay,
    onrelease,
    onclip,
    ontransport,
    onopen,
    onconnect,
    onfail,
  }: Props = $props()

  let element: HTMLDivElement
  let view = $state.raw<View>()

  onMount(() => {
    let made: View | undefined
    let gone = false
    createView(element, {
      onselect: (id, add) => onselect(id, add),
      onmove: (cells) => onmove(cells),
      onpreview: (node, param, value) => onpreview(node, param, value),
      onbuilding: (on) => onbuilding(on),
      onedit: (node, param, value) => onedit(node, param, value),
      onprop: (node, prop, value) => onprop(node, prop, value),
      onplay: (node, note) => onplay(node, note),
      onrelease: (node, note) => onrelease(node, note),
      onclip: (node) => onclip(node),
      ontransport: (node) => ontransport(node),
      onopen: (node) => onopen(node),
      onconnect: (from, to, param, ports) => onconnect(from, to, param, ports),
      antialias: untrack(() => antialias),
    }).then(
      (result) => {
        // it may arrive after this was taken down
        if (gone) result.destroy()
        // tests find nodes on screen with it
        else {
          view = made = Object.assign(element, { view: result }).view
          putBack(result)
        }
      },
      (error) => !gone && onfail(error as Error),
    )
    return () => {
      gone = true
      carried = made?.pose()
      made?.destroy()
    }
  })

  /** The camera is framed with the first state that the view gets: puts it where it was then. */
  function putBack(result: View) {
    const pose = carried
    carried = undefined
    if (!pose) return
    let tries = 0
    const attempt = () => {
      if (result.pose()) result.putAt(pose)
      else if (++tries < 120) requestAnimationFrame(attempt)
    }
    requestAnimationFrame(attempt)
  }

  /** The notes that are sent to a keyboard or a pad now, shown as a dot on its keys. */
  export function heard(node: string, notes: readonly number[]) {
    view?.heard(node, notes)
  }

  /** A note starts or ends on a MIDI monitor. */
  export function note(node: string, note: number, on: boolean) {
    view?.note(node, note, on)
  }

  /** Shows a key of a keyboard as held, or none of it. */
  export function hit(node: string, notes?: number | readonly number[]) {
    view?.hit(node, notes)
  }

  /** The selected nodes go up or down by floors. */
  /** The camera tilts to the next step of the panel. */
  export function stepTilt(by: 1 | -1) {
    view?.stepTilt(by)
  }

  /** The camera turns a step about what it looks at. */
  export function turn(by: 1 | -1) {
    view?.turn(by)
  }

  /** The ids of the nodes, in the order of the code. */
  export function nodes() {
    return Object.keys(view?.cells() ?? {})
  }

  /** Brings a node into sight. */
  export function reveal(id: string) {
    view?.reveal(id)
  }

  /** The camera comes closer or goes further by a step. */
  export function dolly(by: 1 | -1) {
    view?.dolly(by)
  }

  /** The camera goes a step along the screen and the floor. */
  export function pan(right: -1 | 0 | 1, up: -1 | 0 | 1) {
    view?.pan(right, up)
  }

  export function shiftFloor(by: number) {
    view?.shiftFloor(by)
  }

  /** Looks at all of the graph again. */
  export function resetView() {
    view?.resetView()
  }

  /** Gives the view the shape of a picture, or none: see `View.setShape`. */
  export function setShape(shape: Parameters<NonNullable<typeof view>['setShape']>[0]) {
    view?.setShape(shape)
  }

  /** Calls back after each frame that is drawn, to record those. */
  export function afterDraw(call: Parameters<NonNullable<typeof view>['afterDraw']>[0]) {
    return view?.afterDraw(call) ?? (() => {})
  }

  /** Draws the graph of the frames in the picture. */
  export function diagnose(on: boolean) {
    view?.diagnose(on)
  }

  /** Begins a render of the picture, frame by frame: see `View.beginRender`. */
  export async function beginRender(shape: { width: number; height: number }, fps: number) {
    await view?.beginRender(shape, fps)
  }

  /** The next frame of a render, and the canvas that it is drawn on. */
  export function renderFrame() {
    return view?.renderFrame()
  }

  /** Ends a render: the view draws by itself again. */
  export function endRender() {
    view?.endRender()
  }

  /** The canvas that the 3D view draws on, to record. */
  export function canvas() {
    return element?.querySelector('canvas') ?? undefined
  }

  /** Where the camera is, or none before the view is framed. */
  export function pose() {
    return view?.pose()
  }

  /** The camera flies to a pose in `ms`, and the autopilot leaves it be. */
  export function flyTo(pose: Parameters<NonNullable<typeof view>['flyTo']>[0], ms: number) {
    view?.flyTo(pose, ms)
  }

  /** Puts the camera at a pose, with no glide. */
  export function putAt(pose: Parameters<NonNullable<typeof view>['putAt']>[0]) {
    view?.putAt(pose)
  }

  /** Where a node, or the middle of a link, is on screen, in pixels from the top left. */
  export function locate(id: string) {
    return view?.locate(id)
  }

  /** The cell of every node. */
  export function cells() {
    return view?.cells() ?? {}
  }

  /** Shows nodes in other cells without writing them, or the written ones again. */
  export function preview(cells?: Record<string, NodeCell>) {
    view?.preview(cells)
  }

  /** The cell under a point of the page is where the next new node goes. */
  export function pointAt(x: number, y: number) {
    view?.pointAt(x, y)
  }

  /** The cell for a new node of this type. */
  export function freeCell(type: string, floor?: number) {
    return view?.freeCell(type, floor) ?? ([0, 0] as NodeCell)
  }

  /** Whether the cell is free for the node, or for a node of the type. */
  export function fits(cell: NodeCell, who: { node: string } | { type: string }) {
    return view?.fits(cell, who) ?? true
  }

  /** The floor that the camera is on. */
  export function floor() {
    return view?.floor() ?? 0
  }

  /** Cells for a block of new nodes, near the last click. */
  export function freeCells(relative: Record<string, NodeCell>) {
    return view?.freeCells(relative) ?? relative
  }

  $effect(() => view?.update(show))
  $effect(() => view?.live(live))
</script>

<!-- one stop of the tab chain: the nodes are passed with Tab, and the selection is what shows it -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={element} data-view="3d" tabindex="0" role="application" aria-label="3D view"></div>

<style>
  div {
    position: absolute;
    inset: 0;
    overflow: hidden;
    outline: none;
  }
</style>
