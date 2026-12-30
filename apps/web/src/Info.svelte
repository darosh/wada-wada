<script lang="ts">
  // The facts of the selected node or link, in the top right corner.
  import type { Graph, NodeLive } from '@wada-wada/graph'
  import { sourcesOf } from '@wada-wada/graph'
  import { typeName } from '@wada-wada/ui-3d'
  import { formatLines } from './lines.ts'
  import type { Theme } from '@wada-wada/ui-3d'

  interface Props {
    graph: Graph
    live: Record<string, NodeLive>
    /** The node or link. */
    id: string
    theme: Theme
    /** Why it cannot be removed, or empty. */
    kept: string
    /** The hud is asleep. */
    faded: boolean
    /** How high it is: for what is placed under it. */
    height?: number
  }
  let { graph, live, id, theme, kept, faded, height = $bindable(0) }: Props = $props()

  const node = $derived(graph.nodes.find((n) => n.id === id))
  const edge = $derived(graph.edges.find((e) => e.id === id))
  const state = $derived(live[edge?.from ?? id])
  const lines = $derived(
    [...new Set(sourcesOf(graph, id).map((s) => s.line))].toSorted((a, b) => a - b),
  )
  const name = $derived(
    (edge ? `${edge.from} → ${edge.to}${edge.param ? `.${edge.param}` : ''}` : id).replaceAll(
      '/',
      ' / ',
    ),
  )
  const type = $derived(edge ? `${edge.kind} cable` : node ? typeName(node.type) : '')
  /** The function that makes the node, if it is made in one. */
  const inside = $derived(node?.source?.fn ?? /is created inside (.+?)(?:\(\))?$/.exec(kept)?.[1])
  /** The library object that it is part of, such as a synth: the types, outermost first. */
  const library = $derived(node?.group?.map((step) => step.type).join(' / '))
  /** The lines that also use the node, when that is what keeps it. */
  const usage = $derived([...kept.matchAll(/is also used on line (\d+)/g)].map((m) => Number(m[1])))
  /** The audio engine, when the node is the destination. */
  const engine = $derived(node?.type === 'AudioDestinationNode' ? state?.engine : undefined)
  const service = $derived(engine ? engine.gates + engine.taps : 0)
  /** Instances that started and have not ended: only for what is started. */
  const running = $derived(
    state && state.started ? Math.max(0, state.started - state.ended) : undefined,
  )
</script>

<aside
  class={{ faded }}
  bind:offsetHeight={height}
  data-info
  style:--text={theme.text}
  style:--back={theme.background}
  style:--line={theme.grid}
>
  <strong>{name}</strong>
  <dl>
    <dt>type</dt>
    <dd>{type}</dd>
    {#if lines.length}
      <dt>code</dt>
      <dd>{formatLines(lines)}</dd>
    {/if}
    {#if library || inside}
      <dt>inside</dt>
      <dd>{[library, inside && `${inside}()`].filter(Boolean).join(' / ')}</dd>
    {/if}
    {#if usage.length}
      <dt>usage</dt>
      <dd>{formatLines(usage)}</dd>
    {/if}
    {#if node && state && !node.event}
      <dt>created</dt>
      <dd>{state.created}×</dd>
      {#if running !== undefined}
        <dt>running</dt>
        <dd>{running}×</dd>
      {/if}
    {/if}
  </dl>
  {#if engine}
    <dl class="engine">
      <dt>nodes</dt>
      <dd>{engine.held} of the code, {service} of the app</dd>
      <dt>made</dt>
      <dd>{engine.created}×, {engine.connections} connected</dd>
      <dt>app</dt>
      <dd>{engine.gates} gates, {engine.taps} taps</dd>
      <dt>clock</dt>
      <dd>
        {engine.lag > 0.05 ? `${engine.lag.toFixed(1)} s behind` : 'in time'}, longest stop
        {Math.round(engine.stall)} ms
      </dd>
    </dl>
  {/if}
</aside>

<style>
  aside {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 7;
    max-width: 280px;
    padding: 8px 12px;
    border: 0 solid var(--line);
    border-width: 0 0 1px 1px;
    border-radius: 0 0 0 16px;
    background: color-mix(in srgb, var(--back) 85%, transparent);
    color: var(--text);
    font-size: 12px;
    pointer-events: none;
    overflow-wrap: anywhere;
    transition: opacity 0.4s;
  }
  .faded {
    opacity: 0;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 10px;
    margin: 6px 0 0;
  }
  .engine {
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  dt {
    opacity: 0.6;
  }
  dd {
    margin: 0;
  }
</style>
