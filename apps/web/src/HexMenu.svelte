<script lang="ts">
  // The menu of the honeycomb, over the 3D view: open while Alt is down, or the right button.
  // What is under the pointer when the key or the button comes up is chosen.
  // First prototype: in the DOM, in one SVG. Meant to move to the scene later.
  import { abbreviate, HEX_MENU, type Cell, type HexItem } from './hexmenu-config.ts'
  import { typed } from './keys.ts'
  import { iconOf } from './node-icons.ts'

  interface Props {
    /** The node types that can be added now: what is not here is left out of the menu. */
    types: readonly string[]
    /** Nothing can be added now: the menu does not open. */
    disabled?: boolean
    /** A cell with a type was chosen. */
    onpick: (type: string) => void
    /** The menu was opened, with the pointer at this point of the page. */
    onopen?: (x: number, y: number) => void
    onmenu?: (open: boolean) => void
  }
  let { types, disabled = false, onpick, onopen, onmenu }: Props = $props()

  const S3 = Math.sqrt(3)
  /** Where a cell is, from the middle of the menu: `side` is for cells that sit on a side. */
  const px = (cell: Cell, size: number, side?: boolean) =>
    side
      ? { x: size * 1.5 * cell[0], y: size * S3 * (cell[1] + cell[0] / 2) }
      : { x: size * S3 * (cell[0] + cell[1] / 2), y: size * 1.5 * cell[1] }
  /** The cell that a point is in. */
  function cellAt(x: number, y: number, size: number, side?: boolean): Cell {
    const r = side ? (-x / 3 + (S3 / 3) * y) / size : y / (1.5 * size)
    const q = side ? ((2 / 3) * x) / size : x / (S3 * size) - r / 2
    let a = Math.round(q)
    let b = Math.round(r)
    const c = Math.round(-q - r)
    const da = Math.abs(a - q)
    const db = Math.abs(b - r)
    const dc = Math.abs(c + q + r)
    if (da > db && da > dc) a = -b - c
    else if (db > dc) b = -a - c
    return [a, b]
  }
  const cornerPoints = (size: number, side?: boolean): [number, number][] =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = (i * Math.PI) / 3 + (side ? 0 : Math.PI / 6)
      return [size * Math.cos(angle), size * Math.sin(angle)]
    })
  const asPoints = (points: [number, number][]) =>
    points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const corners = (size: number, side?: boolean) => asPoints(cornerPoints(size, side))

  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  /** One side of the hull: from the first point of the sorted ones to the last. */
  function chain(list: [number, number][]): [number, number][] {
    const out: [number, number][] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  /** The convex hull of points: the shape that a rubber band round them has. */
  function hull(points: [number, number][]): [number, number][] {
    const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
    return [...chain(sorted), ...chain(sorted.toReversed())]
  }

  /** The cells around a middle, from it outward, ring by ring, as many as `count` that `taken` does not have. */
  function spiral(count: number, fromCenter: boolean, taken: Set<string>): Cell[] {
    const out: Cell[] = []
    const add = (cell: Cell) => {
      if (out.length < count && !taken.has(`${cell[0]},${cell[1]}`)) out.push(cell)
    }
    if (fromCenter) add([0, 0])
    const walk: Cell[] = [
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
      [1, 0],
      [0, 1],
    ]
    for (let k = 1; out.length < count; k++) {
      // from the cell `k` to the right, around
      let q = k
      let r = 0
      for (const [dq, dr] of walk)
        for (let i = 0; i < k; i++) {
          add([q, r])
          q += dq
          r += dr
        }
    }
    return out
  }

  /** Whether an item is in the menu: a folder with such in it, a type that can be added, or a cell with neither. */
  const alive = (item: HexItem): boolean =>
    item.items ? item.items.some(alive) : item.type ? types.includes(item.type) : true
  const kids = (items?: HexItem[]) => (items ?? []).filter(alive)

  type Placed = { item: HexItem; cell: Cell; x: number; y: number }
  /** One menu: the root, or the submenu of a folder that is open. */
  interface Level {
    cells: Placed[]
    size: number
    side?: boolean
    margin: number
    /** The circle that the shape behind the cells is, when it is `radial`. */
    disc?: { x: number; y: number; r: number }
  }

  /** The smallest circle that has all the cells in it, a margin wider (found by stepping toward the farthest). */
  function enclose(cells: Placed[], cellSize: number, margin: number) {
    if (!cells.length) return undefined
    const reach = (c: Placed) => (isCircle(c.item) ? cellSize * COS : cellSize)
    let x = cells.reduce((sum, c) => sum + c.x, 0) / cells.length
    let y = cells.reduce((sum, c) => sum + c.y, 0) / cells.length
    const far = () => {
      let best = cells[0]
      let most = -Infinity
      for (const c of cells) {
        const d = Math.hypot(c.x - x, c.y - y) + reach(c)
        if (d > most) [best, most] = [c, d]
      }
      return { best, most }
    }
    for (let k = 1; k <= 300; k++) {
      const { best } = far()
      x += (best.x - x) / (k + 1)
      y += (best.y - y) / (k + 1)
    }
    return { x, y, r: far().most + margin }
  }

  /** The cells of a menu where they are: those with a place first, the spiral fills the rest. */
  function placeLevel(
    items: HexItem[],
    size: number,
    side: boolean | undefined,
    fromCenter: boolean,
    taken: string[],
    at: { x: number; y: number },
  ): Placed[] {
    const used = new Set(taken)
    for (const item of items) if (item.cell) used.add(`${item.cell[0]},${item.cell[1]}`)
    const auto = spiral(items.filter((i) => !i.cell).length, fromCenter, used)
    return items.map((item) => {
      const cell = item.cell ?? auto.shift()!
      const p = px(cell, size, side)
      return { item, cell, x: at.x + p.x, y: at.y + p.y }
    })
  }

  /** The folders that are open, the first in the root menu. Raw: the items are compared as they are. */
  let open = $state.raw<HexItem[]>([])
  let origin = $state<{ x: number; y: number }>()
  let shift = $state({ x: 0, y: 0 })
  // the overlay lets the pointer through, so the view under it would set the cursor: the page forces the default
  $effect(() => {
    if (!origin) return
    document.documentElement.classList.add('hexmenu-open')
    return () => document.documentElement.classList.remove('hexmenu-open')
  })
  let progress = { left: 0, right: 0, top: 0, bottom: 0 }
  /** The cell under the pointer. */
  let hover = $state<{ level: number; index: number }>()
  /** How far the menu was cut off at most on each side, and how far the pointer went toward each. */
  let reached = { left: 0, right: 0, top: 0, bottom: 0 }
  /** What opened it: a button of the mouse, or the Alt key. */
  let opener: number | 'alt' | undefined
  /** The last place of the pointer, and whether it is over the 3D view. */
  let last = { x: 0, y: 0, over: false }

  const size = HEX_MENU.size

  /** The picture of the cell under the pointer, shown in the middle of the root menu. */
  const icon = $derived.by(() => {
    const type = hover ? levels[hover.level]?.cells[hover.index]?.item.type : undefined
    return type ? iconOf(type) : undefined
  })

  /** The menus that are open: the root, and the submenu of each folder that is open. */
  const levels = $derived.by((): Level[] => {
    const root: Level = {
      cells: placeLevel(kids(HEX_MENU.items), size, HEX_MENU.side, false, [], { x: 0, y: 0 }),
      size,
      side: HEX_MENU.side,
      margin: HEX_MENU.background.margin,
    }
    if (HEX_MENU.radial) root.disc = enclose(root.cells, size, root.margin)
    const out = [root]
    for (const folder of open) {
      const parent = out.at(-1)!
      const from = parent.cells.find((c) => c.item === folder)
      if (!from) break
      const own = { ...HEX_MENU.folder, ...folder }
      const subSize = size * own.scale
      let cx: number
      let cy: number
      if (own.anchor) {
        ;({ x: cx, y: cy } = px(own.anchor, size, HEX_MENU.side))
      } else {
        // away from the middle of the menu that has the folder, which is where its first cell is
        const length = Math.hypot(from.x, from.y) || 1
        const push = own.push * size * S3
        cx = from.x + (from.x / length) * push
        cy = from.y + (from.y / length) * push
      }
      const cells = placeLevel(kids(folder.items), subSize, own.side, own.spiralFromCenter, [], {
        x: cx,
        y: cy,
      })
      out.push({
        cells,
        size: subSize,
        side: own.side,
        margin: own.margin,
        disc: own.radial ? enclose(cells, subSize, own.margin) : undefined,
      })
    }
    return out
  })
  /** Circles are cells with a type, in a hexagon: the folders and the rest are hexagons. */
  function isCircle(item: HexItem) {
    return !!item.type && !item.items
  }
  /** What the shape behind a menu is made of: a cell, and whether it is a circle. */
  type Backed = { x: number; y: number; cell: Cell; round: boolean }
  function backed(c: Placed): Backed {
    return { x: c.x, y: c.y, cell: c.cell, round: isCircle(c.item) }
  }
  /** The pairs of neighbours of which one is a circle: a bar joins them, and two circles have a pill. */
  function bridges(cells: Backed[]): [Backed, Backed][] {
    const out: [Backed, Backed][] = []
    for (const [i, a] of cells.entries())
      for (const b of cells.slice(i + 1)) {
        const dq = a.cell[0] - b.cell[0]
        const dr = a.cell[1] - b.cell[1]
        if ((a.round || b.round) && Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr) === 2)
          out.push([a, b])
      }
    return out
  }
  const labelOf = (item: HexItem) => item.label ?? abbreviate(item.type ?? '')

  const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
  const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1]

  /**
   * Slides the menu as the pointer goes toward an edge: what is beyond the edge, of all the menus that
   * are open, comes in as the pointer goes there. It stays there when the pointer comes back.
   */
  function slide(clientX: number, clientY: number) {
    if (!origin) return
    // how far the menus reach on each side, of the middle of the root
    let [left, right, top, bottom] = [0, 0, 0, 0]
    for (const level of levels) {
      const pad = level.size + level.margin
      if (level.disc) {
        const { x, y, r } = level.disc
        left = Math.max(left, r - x)
        right = Math.max(right, r + x)
        top = Math.max(top, r - y)
        bottom = Math.max(bottom, r + y)
        continue
      }
      for (const c of level.cells) {
        left = Math.max(left, pad - c.x)
        right = Math.max(right, pad + c.x)
        top = Math.max(top, pad - c.y)
        bottom = Math.max(bottom, pad + c.y)
      }
    }
    const room = HEX_MENU.reveal.margin
    const o = {
      left: Math.max(0, left + room - origin.x),
      right: Math.max(0, origin.x + right + room - innerWidth),
      top: Math.max(0, top + room - origin.y),
      bottom: Math.max(0, origin.y + bottom + room - innerHeight),
    }
    // what was cut off once is kept, even when a submenu that reached so far is closed
    for (const side of ['left', 'right', 'top', 'bottom'] as const)
      reached[side] = Math.max(reached[side], o[side])
    const travel = HEX_MENU.reveal.travel
    const toward = {
      left: origin.x - clientX,
      right: clientX - origin.x,
      top: origin.y - clientY,
      bottom: clientY - origin.y,
    }
    const way = {
      left: origin.x,
      right: innerWidth - origin.x,
      top: origin.y,
      bottom: innerHeight - origin.y,
    }
    for (const side of ['left', 'right', 'top', 'bottom'] as const)
      progress[side] = Math.max(
        progress[side],
        clamp01(toward[side] / Math.max(1, Math.min(way[side], travel))),
      )
    shift = {
      x: reached.left * progress.left - reached.right * progress.right,
      y: reached.top * progress.top - reached.bottom * progress.bottom,
    }
  }

  /** Finds the cell under a point, from the middle of the root, and opens or closes submenus for it. */
  function pick(x: number, y: number) {
    // the submenu that opened last is on top
    for (let level = levels.length - 1; level >= 0; level--) {
      const { cells, size: cellSize, side } = levels[level]
      for (const [index, c] of cells.entries())
        if (same(cellAt(x - c.x, y - c.y, cellSize, side), [0, 0])) {
          hover = { level, index }
          const folder = c.item.items && !c.item.disabled ? c.item : undefined
          // a folder opens, any other cell closes the submenus after it
          const next = folder ? [...open.slice(0, level), folder] : open.slice(0, level)
          if (next.length === open.length && next.every((f, i) => f === open[i])) return false
          open = next
          return true
        }
    }
    hover = undefined
    return false
  }

  function move(event: PointerEvent) {
    last = {
      x: event.clientX,
      y: event.clientY,
      over: !!(event.target as Element | null)?.closest?.('[data-view="3d"]'),
    }
    if (!origin) return
    // the view under the menu does not see the pointer: no highlight, no cursor changes
    event.stopPropagation()
    slide(event.clientX, event.clientY)
    const changed = pick(event.clientX - origin.x - shift.x, event.clientY - origin.y - shift.y)
    // the submenu may reach beyond the edge: the menu moves to show it
    if (changed) slide(event.clientX, event.clientY)
  }

  /** The ways that the arrows go, on the screen. */
  const WAYS: Record<string, [number, number]> = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }

  /**
   * The arrows go to the cell that is nearest in their way from the one that is lit, of all the menus
   * that are open: a way that has two the same (right, from the middle) goes to the upper. A folder
   * opens as it does under the pointer.
   */
  function step([dx, dy]: [number, number]) {
    const from = hover ? levels[hover.level]?.cells[hover.index] : undefined
    if (!origin || !from) return
    let best: { c: Placed; score: number } | undefined
    for (const level of levels)
      for (const c of level.cells) {
        const d = Math.hypot(c.x - from.x, c.y - from.y)
        if (d < 1) continue
        // within 60 degrees of the way; those that lie more across it cost more
        const cos = ((c.x - from.x) * dx + (c.y - from.y) * dy) / d
        if (cos < 0.45) continue
        const score = d * (1 + 2 * (1 - cos))
        const tie = best && Math.abs(score - best.score) < 1e-6 * best.score
        if (!best || score < best.score - 1e-6 * best.score || (tie && c.y < best.c.y))
          best = { c, score }
      }
    if (!best) return
    const { c } = best
    const changed = pick(c.x, c.y)
    slide(origin.x + c.x, origin.y + c.y)
    // the submenu may reach beyond the edge: the menu moves to show it
    if (changed) slide(origin.x + c.x, origin.y + c.y)
  }

  function openAt(by: number | 'alt', x: number, y: number) {
    opener = by
    origin = { x, y }
    progress = { left: 0, right: 0, top: 0, bottom: 0 }
    reached = { left: 0, right: 0, top: 0, bottom: 0 }
    shift = { x: 0, y: 0 }
    open = []
    hover = undefined
    pick(0, 0)
    onmenu?.(true)
    onopen?.(x, y)
  }

  function close(run: boolean) {
    const item = run && hover ? levels[hover.level]?.cells[hover.index]?.item : undefined
    const type = item && !item.disabled ? item.type : undefined
    origin = undefined
    open = []
    hover = undefined
    opener = undefined
    onmenu?.(false)
    if (type) onpick(type)
  }

  function down(event: PointerEvent) {
    if (origin) {
      // a click while Alt holds the menu is not for the view under it
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.button !== 2 || disabled) return
    // only over the 3D view: not over the buttons, the code or the panels
    if (!(event.target as Element | null)?.closest?.('[data-view="3d"]')) return
    event.preventDefault()
    event.stopPropagation()
    openAt(event.button, event.clientX, event.clientY)
  }
  function up(event: PointerEvent) {
    if (!origin) return
    event.preventDefault()
    event.stopPropagation()
    if (opener !== 'alt' && event.button === opener) close(true)
  }
  function keydown(event: KeyboardEvent) {
    if (origin) {
      const way = WAYS[event.key]
      const choose = event.key === 'Enter' || event.key === ' '
      // the keys of the menu are not for what is under it, nor for the browser
      if (way || choose || event.key === 'Escape' || event.key === 'Tab') {
        event.preventDefault()
        event.stopPropagation()
      }
      if (event.key === 'Escape') close(false)
      else if (choose) close(true)
      else if (way) step(way)
      return
    }
    // a field keeps its keys: Alt is how some layouts type a bracket
    if (event.key !== 'Alt' || event.repeat || !last.over || disabled || typed(event)) return
    openAt('alt', last.x, last.y)
  }
  function keyup(event: KeyboardEvent) {
    if (origin && opener === 'alt' && event.key === 'Alt') close(true)
  }

  const gap = HEX_MENU.gap / 2
  const COS = Math.cos(Math.PI / 6)
  const isHover = (level: number, index: number) => hover?.level === level && hover.index === index
  /** The cells of a menu, the one under the pointer last: its outline is whole. */
  const ordered = (level: number) =>
    levels[level].cells
      .map((c, i) => ({ c, i }))
      .toSorted((x, y) => Number(isHover(level, x.i)) - Number(isHover(level, y.i)))
</script>

<svelte:window
  onpointerdowncapture={down}
  onpointermovecapture={move}
  onpointerupcapture={up}
  onpointercancel={() => origin && close(false)}
  onblur={() => origin && close(false)}
  oncontextmenucapture={(e) => {
    // the menu that the browser has for the right button, over the 3D view only
    if (origin || (e.target as Element | null)?.closest?.('[data-view="3d"]')) e.preventDefault()
  }}
  onkeydowncapture={keydown}
  onkeyup={keyup}
/>

{#snippet shapes(
  cells: Backed[],
  cellSize: number,
  margin: number,
  side: boolean | undefined,
  extra: number,
  disc?: { x: number; y: number; r: number },
)}
  <!-- a margin wider than the cell, and `extra` more: hexagons, circles, and what joins the circles -->
  {const round = $derived(Math.min(HEX_MENU.background.round, margin))}
  {const hexRadius = $derived(cellSize + (margin - round) / COS)}
  {const reach = $derived(cellSize * COS + margin + extra)}
  <g stroke-width={2 * round + 2 * extra} stroke-linejoin="round">
    {#if disc}
      <!-- radial: one circle for all -->
      <circle cx={disc.x} cy={disc.y} r={disc.r + extra} stroke="none" />
    {/if}
    {#each disc ? [] : cells as c, i (i)}
      {#if c.round}
        <circle cx={c.x} cy={c.y} r={reach} stroke="none" />
      {:else}
        <polygon points={corners(hexRadius, side)} transform="translate({c.x} {c.y})" />
      {/if}
    {/each}
    {#each disc ? [] : bridges(cells) as [a, b], i (i)}
      {#if a.round && b.round}
        <!-- two circles: a pill -->
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke-width={2 * reach} stroke-linecap="round" />
      {:else}
        <!-- a circle and a hexagon: a band that touches the circle on its sides and ends at the corners of the hexagon -->
        {const [c, h] = $derived(a.round ? [a, b] : [b, a])}
        {const rim = $derived(cellSize * COS + margin - round)}
        <polygon
          points={asPoints(
            hull([
              ...Array.from({ length: 36 }, (_, k): [number, number] => [
                c.x + rim * Math.cos((k * Math.PI) / 18),
                c.y + rim * Math.sin((k * Math.PI) / 18),
              ]),
              ...cornerPoints(hexRadius, side).map(([x, y]): [number, number] => [
                h.x + x,
                h.y + y,
              ]),
            ]),
          )}
        />
      {/if}
    {/each}
  </g>
{/snippet}

{#snippet backdrop(
  id: string,
  cells: Backed[],
  cellSize: number,
  margin: number,
  side?: boolean,
  disc?: { x: number; y: number; r: number },
)}
  <!-- the cells together: the fill and the outline are both cut out by it -->
  {const line = $derived(HEX_MENU.background.line)}
  <mask id="{id}-fill" maskUnits="userSpaceOnUse" x="-4000" y="-4000" width="8000" height="8000">
    <g fill="white" stroke="white">{@render shapes(cells, cellSize, margin, side, 0, disc)}</g>
  </mask>
  <mask id="{id}-edge" maskUnits="userSpaceOnUse" x="-4000" y="-4000" width="8000" height="8000">
    <g fill="white" stroke="white">{@render shapes(cells, cellSize, margin, side, line, disc)}</g>
    <g fill="black" stroke="black">{@render shapes(cells, cellSize, margin, side, 0, disc)}</g>
  </mask>
  <rect class="back" x="-4000" y="-4000" width="8000" height="8000" mask="url(#{id}-fill)" />
  <rect class="edge" x="-4000" y="-4000" width="8000" height="8000" mask="url(#{id}-edge)" />
{/snippet}

{#if origin}
  <svg class="hex" data-hexmenu width="100%" height="100%" aria-hidden="true">
    <g
      transform="translate({origin.x + shift.x} {origin.y + shift.y})"
      style:--dim={HEX_MENU.look.dimmed}
    >
      {#each levels as level, n (n)}
        {const deeper = $derived(n < levels.length - 1)}
        {@render backdrop(
          `hexmenu-${n}`,
          level.cells.map(backed),
          level.size,
          level.margin,
          level.side,
          level.disc,
        )}
        {#each ordered(n) as { c, i } (i)}
          {const on = $derived(isHover(n, i) && !c.item.disabled)}
          {const opened = $derived(deeper && open[n] === c.item)}
          <g
            class={['cell', { on, disabled: c.item.disabled, dim: deeper && !opened }]}
            transform="translate({c.x} {c.y})"
          >
            {#if isCircle(c.item)}
              <circle class="base" r={(level.size - gap) * COS} />
              {#if on || opened}<circle class="hl" r={(level.size - gap) * COS} />{/if}
            {:else}
              <polygon class="base" points={corners(level.size - gap, level.side)} />
              {#if on || opened}
                <polygon class="hl" points={corners(level.size - gap, level.side)} />
              {/if}
            {/if}
            <text font-size={level.size * HEX_MENU.look.fontSize}>{labelOf(c.item)}</text>
          </g>
        {/each}
      {/each}
      {#if icon}
        {const d = $derived(2 * (size - gap) * COS)}
        <image href={icon} x={-d / 2} y={-d / 2} width={d} height={d} />
      {/if}
    </g>
  </svg>
{/if}

<style>
  :global(html.hexmenu-open),
  :global(html.hexmenu-open *) {
    cursor: default !important;
  }
  .hex {
    position: fixed;
    inset: 0;
    z-index: 40;
    pointer-events: none;
    user-select: none;
  }
  /* the shape behind the cells of a menu has the colour of the other menus */
  .back {
    fill: var(--hex-back);
  }
  .edge {
    fill: var(--hex-back-edge);
  }
  .base {
    fill: var(--hex-base);
    stroke: var(--hex-cell-line);
  }
  /* the cell under the pointer, or the category that is open */
  .hl {
    fill: var(--hex-cell-hover);
    stroke: var(--hex-cell-hover-line);
  }
  .on .hl {
    stroke: var(--hex-choice-line);
    stroke-dasharray: 4 4;
  }
  .dim {
    opacity: var(--dim);
  }
  text {
    fill: var(--hex-label);
    text-anchor: middle;
    dominant-baseline: central;
    font-family: inherit;
    font-weight: 600;
    letter-spacing: 0.04em;
  }
  .disabled text,
  .dim text {
    fill: var(--hex-label-dim);
  }
</style>
