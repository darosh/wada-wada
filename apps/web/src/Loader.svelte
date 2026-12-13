<script lang="ts">
  // A small island of hexagons, which lights up as a document loads.
  import { onMount } from 'svelte'
  import { corners, fit, island, lit } from './island.ts'

  interface Props {
    /** 0 to 1 when it is known how far it is, else waves go over it. */
    done?: number
    /** Of the lines that are lit, and of those that are not. */
    accent: string
    dim: string
    size?: number
  }
  let { done, accent, dim, size = 144 }: Props = $props()

  const cells = island(Math.floor(Math.random() * 2 ** 31))
  // the island is made for one size, which does not change
  // svelte-ignore state_referenced_locally
  const { radius, x, y } = fit(cells, size - 8)
  const shapes = cells.map((cell) =>
    corners(cell, radius)
      .map(([cx, cy]) => `${(cx + x + 4).toFixed(1)},${(cy + y + 4).toFixed(1)}`)
      .join(' '),
  )

  let time = $state(0)
  onMount(() => {
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      time = (now - start) / 1000
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  })
</script>

<svg width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true">
  {#each shapes as points, i (i)}
    {@const on = lit(cells, i, time, done)}
    <polygon
      {points}
      fill={on ? accent : 'none'}
      fill-opacity="0.18"
      stroke={on ? accent : dim}
      stroke-width={on ? 2 : 1}
      stroke-linejoin="round"
    />
  {/each}
</svg>

<style>
  svg {
    display: block;
  }
  polygon {
    transition:
      stroke 0.25s,
      fill 0.25s,
      fill-opacity 0.25s;
  }
</style>
