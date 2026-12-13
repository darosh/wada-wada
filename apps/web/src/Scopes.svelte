<script lang="ts">
  // The history, the wave and the spectrum along the bottom.
  import type { ScopeData } from '@wada-wada/graph'
  import type { Theme } from '@wada-wada/ui-3d'

  interface Props {
    data: ScopeData | undefined
    theme: Theme
    show: { wave: boolean; history: boolean; spectrum: boolean }
    /** Pixels at the left that the code covers, which the view starts after. */
    inset: number
    /** Where what is at the left ends, and how wide what is at the right is, in pixels. */
    left: number
    right: number
    faded: boolean
  }
  let { data, theme, show, inset, left, right, faded }: Props = $props()

  /** Pixels that stay free between the pictures and the buttons, or the frame rate. */
  const CLEAR = 48
  const WIDTH = 160
  let screen = $state(innerWidth)
  /** At the middle of the view when there is room around, else between what is at the sides. */
  const place = $derived.by(() => {
    const wide = (show.wave ? 1 : 0) + (show.history ? 1 : 0) + (show.spectrum ? 1 : 0)
    const half = (wide * WIDTH) / 2
    const middle = (inset + screen) / 2
    if (middle - half >= left + CLEAR && middle + half <= screen - right - CLEAR) {
      return { left: middle - half, right: screen - middle - half }
    }
    return { left, right: right + 16 }
  })

  const parts = ['history', 'wave', 'spectrum'] as const
  const canvases: Partial<Record<(typeof parts)[number], HTMLCanvasElement>> = $state({})
  /** Moments that the history keeps, which fill its width. */
  const HISTORY = 80
  const past: [number, number][] = []

  function wipe(canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d')!
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = g.strokeStyle = theme.text
    g.lineWidth = 1.5
    return g
  }

  $effect(() => {
    if (!data) return
    const { wave: samples } = data
    let low = Infinity
    let high = -Infinity
    for (const x of samples) {
      low = Math.min(low, x)
      high = Math.max(high, x)
    }
    past.push([low, high])
    if (past.length > HISTORY) past.shift()
    const top = Math.max(1e-3, ...past.map(([a, b]) => Math.max(-a, b)))
    const y = (canvas: HTMLCanvasElement, x: number) => (canvas.height / 2) * (1 - x / top)

    const { wave, history, spectrum } = canvases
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
      for (let i = 0; i < half; i++) g.lineTo((i / half) * wave.width, y(wave, samples[from + i]!))
      g.stroke()
    }
    if (history) {
      // the loudest and the quietest of each moment, to the right edge
      const step = history.width / (HISTORY - 1)
      const x = (i: number) => history.width - step * (past.length - 1 - i)
      const g = wipe(history)
      g.beginPath()
      for (const [i, range] of past.entries()) g.lineTo(x(i), y(history, range[1]))
      for (let i = past.length - 1; i >= 0; i--) g.lineTo(x(i), y(history, past[i]![0]))
      g.closePath()
      g.globalAlpha = 0.3
      g.fill()
      g.globalAlpha = 1
      for (const side of [0, 1] as const) {
        g.beginPath()
        for (const [i, range] of past.entries()) g.lineTo(x(i), y(history, range[side]))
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
  })
</script>

<svelte:window bind:innerWidth={screen} />

<div
  class="strip"
  data-scopes
  class:faded
  style:left="{place.left}px"
  style:right="{place.right}px"
  style:--back={theme.background}
  style:--line={theme.grid}
>
  {#each parts as part (part)}
    {#if show[part]}
      <figure data-scope={part} aria-label={part}>
        <canvas bind:this={canvases[part]} width="320" height="96"></canvas>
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
  }
  canvas {
    display: block;
    width: 100%;
    height: 48px;
    box-sizing: border-box;
    border: 0 solid var(--line);
    border-width: 1px 1px 0 0;
    background: color-mix(in srgb, var(--back) 70%, transparent);
  }
  figure:first-child canvas {
    border-left-width: 1px;
    border-top-left-radius: 16px;
  }
  figure:last-child canvas {
    border-top-right-radius: 16px;
  }
</style>
