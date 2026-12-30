<script lang="ts">
  // The stereometer, the history, the wave, the spectrum and the loudness along the bottom,
  // and for a MIDI node the roll of its notes.
  import type { Loudness, ScopeData } from '@wada-wada/graph'
  import type { Theme } from '@wada-wada/ui-3d'
  import { KEEP, type Played } from './notelog.ts'
  import { ZOOMED_SCOPE_HEIGHT } from './config.ts'
  import { SCOPE_CLEAR, SCOPE_WIDTH } from './hud-fit.ts'
  import { scopePlace } from './screen-effects.svelte.ts'

  interface Props {
    /** The signal of the selected node. Without it only the roll is shown. */
    data: ScopeData | undefined
    /** The notes of the selected MIDI node, and the clock they are timed by. */
    midi?: { log: () => readonly Played[]; now: () => number }
    theme: Theme
    show: {
      wave: boolean
      history: boolean
      spectrum: boolean
      stereo: boolean
      loudness: boolean
      midi: boolean
    }
    /** Pixels at the left that the code covers, which the view starts after. */
    inset: number
    /** Where what is at the left ends, and how wide what is at the right is, in pixels. */
    left: number
    right: number
    faded: boolean
    /** The signal of the selected node, when it has sent some: `data` may be that of the one before, which keeps the frames. */
    fresh?: ScopeData
    /** The node that they are of. A swap goes on from the one before: the history is of the signal, not of a node. */
    id?: string
  }
  let { data, fresh, midi, theme, show, inset, left, right, faded, id }: Props = $props()

  const parts = ['stereo', 'history', 'wave', 'spectrum', 'loudness', 'midi'] as const
  const CLEAR = SCOPE_CLEAR
  const WIDTH = SCOPE_WIDTH
  let screen = $state(innerWidth)
  let tall = $state(innerHeight)
  /** At the middle of the view when there is room around, else between what is at the sides. */
  const place = $derived.by(() => {
    const wide = parts.reduce((sum, part) => sum + (show[part] ? WIDTH[part] : 0), 0)
    const half = wide / 2
    const middle = (inset + screen) / 2
    if (middle - half >= left + CLEAR && middle + half <= screen - right - CLEAR) {
      return { left: middle - half, right: screen - middle - half }
    }
    return { left, right: right + 12 }
  })

  let strip = $state<HTMLElement>()
  // where the scopes are, as they move and change their size: the strip is wider than they are
  // when there is no room to centre them, so it is the first and the last of them that count
  $effect(() => {
    if (!strip) return
    let frame = 0
    let was: { x: number; y: number; width: number } | undefined
    const report = () => {
      frame = requestAnimationFrame(report)
      const first = strip!.firstElementChild?.getBoundingClientRect()
      const last = strip!.lastElementChild?.getBoundingClientRect()
      const box = first && last ? first : strip!.getBoundingClientRect()
      const x = box.left
      const width = first && last ? last.right - first.left : box.width
      const top = strip!.getBoundingClientRect().top
      if (was && was.x === x && was.y === top && was.width === width) return
      was = { x, y: top, width }
      scopePlace.rect = was
    }
    report()
    return () => {
      cancelAnimationFrame(frame)
      scopePlace.rect = undefined
    }
  })

  type Part = (typeof parts)[number]
  const canvases: Partial<Record<Part, HTMLCanvasElement>> = $state({})
  const figures: Partial<Record<Part, HTMLElement>> = $state({})

  /** Pixels that a scope in the middle keeps from the screen and from the code. */
  const MARGIN = 96
  /** The scope that was clicked, which is in the middle and larger until it is clicked again. */
  let open: Part | undefined = $state()
  /** Where it is, and how large, relative to the place that it has in the strip. */
  let box = $state<{ left: number; top: number; width: number; height: number }>()

  $effect(() => {
    if (open && !figures[open]) open = undefined
  })

  // The same canvas, only at another size and place, so that the border and the corners are as before.
  $effect(() => {
    const figure = open && figures[open]
    if (!figure) {
      box = undefined
      return
    }
    // these move the place in the strip
    void [place, show, inset, screen, tall]
    const at = figure.getBoundingClientRect()
    const room = { width: screen - inset - 2 * MARGIN, height: tall - 2 * MARGIN }
    const scale = Math.max(
      1,
      Math.min(room.width / at.width, room.height / at.height, ZOOMED_SCOPE_HEIGHT / at.height),
    )
    const width = at.width * scale
    const height = at.height * scale
    box = {
      left: inset + MARGIN + (room.width - width) / 2 - at.left,
      top: MARGIN + (room.height - height) / 2 - at.top,
      width,
      height,
    }
  })
  /** Moments that the history keeps, which fill its width. */
  const HISTORY = 80
  /** The lowest and the highest of each, and the node that it was of. */
  const past: [number, number, string | undefined][] = []

  function wipe(canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d')!
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = g.strokeStyle = theme.text
    g.lineWidth = 1.5
    return g
  }

  /** Each node has its own scale, in the history and in the wave: a loud one does not make the next flat. */
  function reachesOf(moments: typeof past) {
    const reaches = new Map<string | undefined, number>()
    for (const [a, b, node] of moments)
      reaches.set(node, Math.max(reaches.get(node) ?? 1e-3, -a, b))
    return reaches
  }

  /** Where a value is on the canvas, when `of` is the most that it reaches. */
  const level = (canvas: HTMLCanvasElement, x: number, of: number) =>
    (canvas.height / 2) * (1 - x / of)

  /** The strongest of the stereometer, held for a moment so that its size does not jump. */
  let reach = 0
  /** How the two channels go together, -1 to 1, smoothed. */
  let together = 0

  /** The node that the canvases show now. Another takes them over when its first data is ready. */
  let painted: string | undefined
  /** Another node took over: the peak that the meter holds is of the one before. */
  let peakStale = false
  const metered = new WeakSet<HTMLCanvasElement>()
  /** A node that is silent, or has no stereo, is not waited for longer than this, in ms. */
  const PATIENCE = 600
  let impatient = $state(false)
  $effect(() => {
    void id
    impatient = false
    const timer = setTimeout(() => (impatient = true), PATIENCE)
    return () => clearTimeout(timer)
  })
  /**
   * Whether this data is drawn: until another node has data that is ready, the canvases keep the picture of the one before.
   * Then it goes on as one signal that changed its source: the history keeps the part of the node before.
   */
  function admit(d: ScopeData | undefined) {
    if (!d || (painted !== undefined && id !== painted && !ready(d))) return
    if (painted !== id) peakStale = true
    painted = id
    return d
  }
  /** The first data of a tap is not a picture yet: it is silence. Stereo and loudness come later, and keep the picture of the one before. */
  function ready(d: ScopeData) {
    if (impatient) return true
    return d.wave.some((x) => x !== 0)
  }

  function drawStereo(stereo: HTMLCanvasElement, left: Float32Array, right: Float32Array) {
    const g = stereo.getContext('2d')!
    const size = stereo.width
    const bar = 6 // the correlation, at the bottom
    const centre = size / 2
    let peak = 0
    let both = 0
    let ll = 0
    let rr = 0
    for (let i = 0; i < left.length; i++) {
      const l = left[i]!
      const r = right[i]!
      peak = Math.max(peak, Math.abs(l), Math.abs(r))
      both += l * r
      ll += l * l
      rr += r * r
    }
    reach = Math.max(peak, reach * 0.97, 1e-3)
    const norm = Math.sqrt(ll * rr)
    together = together * 0.7 + (norm > 1e-9 ? both / norm : 0) * 0.3
    // what was drawn fades, so that the cloud has some trail
    g.globalCompositeOperation = 'destination-out'
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.fillRect(0, 0, size, size)
    g.globalCompositeOperation = 'source-over'
    g.clearRect(0, size - bar, size, bar)
    g.fillStyle = g.strokeStyle = theme.text
    // mono is a line up, the left channel alone a line to the left
    const radius = centre - 8 // clear of the correlation
    for (let i = 0; i < left.length; i++) {
      const l = left[i]! / reach
      const r = right[i]! / reach
      g.fillRect(centre + ((r - l) / 2) * radius, centre - ((l + r) / 2) * radius, 1.5, 1.5)
    }
    // the correlation, across the whole square and down to its bottom
    g.fillRect(centre, size - bar + 2, together * centre, bar - 2)
    g.fillStyle = theme.grid
    g.fillRect(0, size - bar, size, 2)
  }

  /** The meter is drawn when it has a value, or never was: without one it keeps what it shows, and is not wiped. */
  function meter(canvas: HTMLCanvasElement, loud: Loudness | undefined) {
    if (!loud && metered.has(canvas)) return
    if (loud && peakStale) fallen = -Infinity
    if (loud) peakStale = false
    metered.add(canvas)
    drawLoudness(canvas, loud)
  }

  /** The ends of the two columns of the loudness, in dB, and the marks between them. */
  const LOUD = 6
  const QUIET = -36
  const MARKS = [0, -6, -12, -24]
  /** dB that the peak column falls in one moment, at most. */
  const FALL = 1.5
  let fallen = -Infinity

  /**
   * True peak at the left and short-term loudness at the right, both up to +6, with the
   * marks in the middle of the square. In the margin, a triangle is at the highest peak,
   * and lights up once that has clipped. Lines are 1 px of the page, which is 2 of the
   * canvas.
   */
  function drawLoudness(canvas: HTMLCanvasElement, loud: Loudness | undefined) {
    const g = wipe(canvas)
    const bottom = canvas.height
    const y = (db: number) =>
      2 * Math.round(((LOUD - Math.min(LOUD, Math.max(QUIET, db))) / (LOUD - QUIET)) * (bottom / 2))
    fallen = loud ? Math.max(loud.peak, fallen - FALL) : -Infinity

    const columns = [
      [24, fallen],
      [58, loud?.shortTerm ?? -Infinity],
    ] as const
    for (const [x, level] of columns) {
      g.fillStyle = theme.grid
      g.fillRect(x, y(0), 14, 2)
      g.fillRect(x, y(0), 2, bottom)
      g.fillRect(x + 12, y(0), 2, bottom)
      if (level <= QUIET) continue
      g.fillStyle = theme.text
      g.globalAlpha = 0.3
      g.fillRect(x + 2, y(level), 10, bottom - y(level))
      g.globalAlpha = 1
      g.fillRect(x + 2, y(level), 10, 2)
    }
    g.fillStyle = g.strokeStyle = theme.grid
    for (const mark of MARKS) g.fillRect(42, y(mark), 12, 2)

    // whole also at either end of the scale
    const at = Math.min(bottom - 7, Math.max(7, y(loud?.truePeak ?? -Infinity) + 1))
    g.beginPath()
    g.moveTo(10, at - 6)
    g.lineTo(20, at)
    g.lineTo(10, at + 6)
    g.closePath()
    const clipped = !!loud && loud.truePeak > 0
    g.fillStyle = theme.text
    if (clipped) g.strokeStyle = theme.text
    g.globalAlpha = clipped ? 1 : 0.3
    g.fill()
    g.globalAlpha = 1
    g.lineWidth = 2
    g.stroke()
  }

  /** The fewest semitones that the roll shows, which the notes are in the middle of. */
  const SPAN = 12

  /** The notes of the last moments as bars that move left, and a note that is held reaches the right edge. */
  function drawRoll(canvas: HTMLCanvasElement, log: readonly Played[], now: number) {
    const g = wipe(canvas)
    const near = log.filter(([, from, to]) => from <= now && now - (to ?? now) <= KEEP)
    if (!near.length) return
    const notes = near.map(([note]) => note)
    const low = Math.min(...notes)
    const high = Math.max(...notes)
    const span = Math.max(SPAN, high - low + 1)
    const bottom = (low + high) / 2 - span / 2
    const row = Math.min(8, canvas.height / span)
    const at = (t: number) => canvas.width - ((now - t) / KEEP) * canvas.width
    for (const [note, from, to] of near) {
      const x = Math.max(0, at(from))
      const y = canvas.height * (1 - (note - bottom + 0.5) / span) - row / 2
      g.fillStyle = to === null ? theme.marker : theme.text
      g.fillRect(x, y, Math.max(2, at(to ?? now) - x), row)
    }
  }

  // the roll moves with the clock, not with the frames of the signal
  $effect(() => {
    const roll = canvases.midi
    if (!roll || !midi) return
    let frame = 0
    const loop = () => {
      drawRoll(roll, midi.log(), midi.now())
      frame = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  })

  $effect(() => {
    const data = admit(fresh)
    if (!data) return
    const { wave: samples } = data
    let low = Infinity
    let high = -Infinity
    for (const x of samples) {
      low = Math.min(low, x)
      high = Math.max(high, x)
    }
    past.push([low, high, id])
    if (past.length > HISTORY) past.shift()
    const reaches = reachesOf(past)
    const near = reaches.get(id)!
    const { wave, history, spectrum, stereo, loudness } = canvases
    if (wave) {
      // start at a rising zero crossing, so a steady tone stands still
      const half = samples.length / 2
      let from = 0
      for (let i = 1; i < half; i++) {
        if (samples[i - 1]! < 0 && samples[i]! >= 0) {
          from = i
          break
        }
      }
      const g = wipe(wave)
      g.beginPath()
      for (let i = 0; i < half; i++)
        g.lineTo((i / half) * wave.width, level(wave, samples[from + i]!, near))
      g.stroke()
    }
    if (history) {
      // the loudest and the quietest of each moment, to the right edge
      const step = history.width / (HISTORY - 1)
      const x = (i: number) => history.width - step * (past.length - 1 - i)
      const scale = (i: number) => reaches.get(past[i]![2])!
      const g = wipe(history)
      g.beginPath()
      for (const [i, range] of past.entries()) g.lineTo(x(i), level(history, range[1], scale(i)))
      for (let i = past.length - 1; i >= 0; i--)
        g.lineTo(x(i), level(history, past[i]![0], scale(i)))
      g.closePath()
      g.globalAlpha = 0.3
      g.fill()
      g.globalAlpha = 1
      for (const side of [0, 1] as const) {
        g.beginPath()
        for (const [i, range] of past.entries())
          g.lineTo(x(i), level(history, range[side], scale(i)))
        g.stroke()
      }
    }
    if (spectrum) {
      const g = wipe(spectrum)
      const bins = data.spectrum
      g.beginPath()
      for (let x = 0; x < spectrum.width; x++) {
        // logarithmic frequency axis
        const bin = Math.floor(Math.pow(bins.length, x / spectrum.width))
        g.lineTo(x, spectrum.height - (bins[bin]! / 255) * spectrum.height)
      }
      g.stroke()
      g.lineTo(spectrum.width, spectrum.height)
      g.lineTo(0, spectrum.height)
      g.closePath()
      g.globalAlpha = 0.3
      g.fill()
      g.globalAlpha = 1
    }
    if (stereo && data.left && data.right) drawStereo(stereo, data.left, data.right)
    if (loudness) meter(loudness, data.loudness)
  })
</script>

<svelte:window bind:innerWidth={screen} bind:innerHeight={tall} />

<div
  class={['strip', { faded }]}
  data-scopes
  bind:this={strip}
  style:left="{place.left}px"
  style:right="{place.right}px"
  style:--back={theme.background}
  style:--line={theme.grid}
>
  {#each parts as part (part)}
    {#if show[part] && (part === 'midi' ? midi : data)}
      <figure data-scope={part} aria-label={part} bind:this={figures[part]}>
        {#if open === part}
          <!-- what the canvas leaves behind, which brings it back -->
          <button
            class="slot"
            type="button"
            aria-label="{part} back"
            onclick={() => (open = undefined)}
          ></button>
        {/if}
        <canvas
          bind:this={canvases[part]}
          width={WIDTH[part] === 48 ? 96 : 320}
          height="96"
          class={{ open: open === part }}
          role="button"
          tabindex="0"
          aria-pressed={open === part}
          style:left={open === part && box ? `${box.left}px` : undefined}
          style:top={open === part && box ? `${box.top}px` : undefined}
          style:width={open === part && box ? `${box.width}px` : undefined}
          style:height={open === part && box ? `${box.height}px` : undefined}
          onclick={() => (open = open === part ? undefined : part)}
          onkeydown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            open = open === part ? undefined : part
          }}
        ></canvas>
      </figure>
    {/if}
  {/each}
</div>

<style>
  .strip {
    position: absolute;
    bottom: 0;
    z-index: 7;
    display: flex;
    justify-content: center;
    align-items: flex-end;
    pointer-events: none;
    transition: opacity 0.4s;
  }
  .faded {
    opacity: 0;
  }
  figure {
    margin: 0;
    width: 160px;
    flex: 0 1 160px;
    min-width: 0;
    height: 48px;
    position: relative;
  }
  .slot {
    position: absolute;
    inset: 0;
    padding: 0;
    cursor: pointer;
    pointer-events: auto;
  }
  .slot,
  canvas {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    pointer-events: auto;
    cursor: pointer;
    transition:
      left 0.3s,
      top 0.3s,
      width 0.3s,
      height 0.3s;
    box-sizing: border-box;
    border: 0 solid var(--line);
    border-width: 1px 1px 0 0;
    background: color-mix(in srgb, var(--back) 85%, transparent);
  }
  /* a scope in the middle stands alone, so it has a border all around */
  canvas.open {
    z-index: 1;
    border-width: 1px;
    border-radius: 16px;
  }
  figure[data-scope='stereo'],
  figure[data-scope='loudness'] {
    width: 48px;
    flex: 0 0 48px;
  }
  figure:first-child canvas,
  figure:first-child .slot {
    border-left-width: 1px;
    border-top-left-radius: 16px;
  }
  figure:last-child canvas,
  figure:last-child .slot {
    border-top-right-radius: 16px;
  }
</style>
