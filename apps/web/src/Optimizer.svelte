<script lang="ts">
  // The search for a layout, in the top left corner: how far the generations are, and the cost.
  import type { Theme } from '@wada-wada/ui-3d'
  import type { Optimization } from './layout-ga/client.ts'
  import { duration, eta } from './midi-import/eta.ts'

  interface Props {
    run: Optimization
    theme: Theme
    /** Pixels at the left that something else covers. */
    left: number
    /** Ends it and puts the nodes back. */
    oncancel: () => void
    /** Takes the panel away, once it is over. */
    onclose: () => void
    /** The hud is asleep. */
    faded: boolean
  }
  let { run, theme, left, oncancel, onclose, faded }: Props = $props()

  const cost = (value: number) => Math.round(value).toLocaleString('en')
  /** Time left, by how far it is: it does not know how soon it will stop improving, so it is a guess. */
  const remaining = $derived(eta(run.progress, 1, run.elapsed))
  const gain = $derived(run.from > 0 ? Math.round((1 - run.overall.cost / run.from) * 100) : 0)
</script>

<aside
  class={{ faded }}
  style:--text={theme.text}
  style:--back={theme.background}
  style:--line={theme.grid}
  style:--accent={theme.selected}
  style:--error={theme.error}
  style:left="{left}px"
>
  <strong>{run.done ? 'Layout optimized' : 'Optimizing layout'}</strong>
  <div
    class="bar"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="1"
    aria-valuenow={run.progress}
  >
    <span style:width="{Math.round(run.progress * 100)}%"></span>
  </div>
  <dl>
    <dt>generation</dt>
    <dd>{run.generation} / {run.generations}</dd>
    <dt>time</dt>
    <dd>
      {duration(run.elapsed)}
      {#if !run.done}{' / '}{remaining === undefined ? '…' : `${duration(remaining)} left`}{/if}
    </dd>
    <dt>best</dt>
    <dd>{cost(run.overall.cost)} <small>{gain > 0 ? `−${gain}%` : ''}</small></dd>
  </dl>
  {#if run.error}<p class="error">{run.error}</p>{/if}
  <div class="buttons">
    {#if run.done}
      <button onclick={onclose}>Close</button>
    {:else}
      <button onclick={oncancel}>Cancel</button>
    {/if}
  </div>
</aside>

<style>
  aside {
    position: absolute;
    top: 0;
    z-index: 7;
    width: 176px;
    padding: 8px 12px;
    border: 0 solid var(--line);
    border-width: 0 1px 1px 0;
    border-radius: 0 0 16px 0;
    background: color-mix(in srgb, var(--back) 85%, transparent);
    color: var(--text);
    font-size: 12px;
    box-sizing: content-box;
    transition: opacity 0.4s;
  }
  .faded {
    opacity: 0;
    pointer-events: none;
  }
  .bar {
    height: 1px;
    margin-top: 12px;
    background: var(--line);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 10px;
    margin: 8px 0 0;
  }
  dt {
    opacity: 0.6;
  }
  dd {
    margin: 0;
  }
  small {
    opacity: 0.6;
  }
  .error {
    margin: 4px 0 0;
    color: var(--error);
  }
  .buttons {
    display: flex;
    gap: 6px;
    margin-top: 12px;
    justify-content: end;
  }
  button {
    width: 50%;
    padding: 2px 6px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
