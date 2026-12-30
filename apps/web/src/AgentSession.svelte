<script lang="ts">
  // What the agent did in its latest session, call by call, for the user to follow along.
  import Panel from './Panel.svelte'
  import { clearLog, onLog, readSession, type LogEntry, type Session } from './agent/log.ts'

  interface Props {
    onclose: () => void
  }
  let { onclose }: Props = $props()

  let session = $state.raw<Session | undefined>(readSession())
  $effect(() => onLog(() => (session = readSession())))

  interface Step {
    action?: string
    [key: string]: unknown
  }
  interface StepResult {
    ok?: boolean
    error?: { code?: string; message?: string }
    created?: string
  }

  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour12: false })

  /** What a step was told, short: its fields but the action, code as its size. */
  function told(step: Step): string {
    const { action: _, ...rest } = step
    return Object.entries(rest)
      .map(([key, value]) => {
        if (key === 'code' && value && typeof value === 'object') {
          const { lines, first } = value as { lines: number; first: string }
          return `${lines} line${lines === 1 ? '' : 's'}${first ? `: ${first}` : ''}`
        }
        if (key === 'bytes') return `${value} bytes`
        return `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`
      })
      .join(' ')
  }

  /** The one line of a call: what it asked. */
  function asked(entry: LogEntry): string {
    const input = (entry.input ?? {}) as Record<string, unknown>
    if (entry.tool === 'act') {
      const steps = (input.steps ?? []) as Step[]
      return `${steps.length} step${steps.length === 1 ? '' : 's'}`
    }
    return Object.entries(input)
      .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join(' ')
  }

  const stepsOf = (entry: LogEntry) =>
    entry.tool === 'act'
      ? (((entry.input as { steps?: Step[] })?.steps ?? []) as Step[]).map((step, i) => ({
          step,
          result: ((entry.steps ?? []) as StepResult[])[i],
        }))
      : []

  /** The newest call is at the bottom, and the list stays there while it grows. */
  let list = $state<HTMLElement>()
  $effect(() => {
    void session
    if (list) list.scrollTop = list.scrollHeight
  })
</script>

<Panel id="agent-session" title="Agent session" {onclose} data-agent-session>
  {#snippet actions()}
    <span class="since">
      {#if session}
        since {time(session.started)}, {session.entries.length} calls
      {:else}
        no calls yet
      {/if}
    </span>
    <button class="go" onclick={clearLog} disabled={!session}>Clear</button>
  {/snippet}
  <div class="list" bind:this={list}>
    {#each session?.entries ?? [] as entry (entry.at + entry.tool)}
      <div class={['call', { failed: !entry.ok }]}>
        <span class="time">{time(entry.at)}</span>
        <b>{entry.tool}</b>
        <span class="asked">{asked(entry)}</span>
        <span class="ms">{entry.ms} ms</span>
        {#if entry.error}<span class="error">{entry.error}</span>{/if}
      </div>
      {#each stepsOf(entry) as { step, result }, i (i)}
        <div class={['step', { failed: result?.ok === false }]}>
          <span class="mark">{result?.ok === false ? '✗' : result ? '✓' : '·'}</span>
          <b>{step.action}</b>
          <span class="asked">{told(step)}</span>
          {#if result?.error}
            <span class="error">{result.error.code}: {result.error.message}</span>
          {/if}
        </div>
      {/each}
    {:else}
      <p>Nothing yet. Calls of an agent show up here as they come.</p>
    {/each}
  </div>
</Panel>

<style>
  .since {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text-dim);
    font-size: 11px;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .go {
    padding: 4px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .go:hover:not(:disabled) {
    background: var(--row-hover);
  }
  .go:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .list {
    min-height: 0;
    overflow: auto;
    padding: 0 4px 4px;
    font:
      12px ui-monospace,
      monospace;
  }
  .list p {
    margin: 8px 0;
    opacity: 0.6;
  }
  .call,
  .step {
    display: flex;
    gap: 6px;
    align-items: baseline;
    min-width: 0;
    padding: 1px 0;
  }
  .call {
    margin-top: 4px;
  }
  .step {
    padding-left: 16px;
  }
  .time,
  .ms,
  .mark {
    opacity: 0.55;
    white-space: nowrap;
  }
  .asked {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0.8;
  }
  .failed .mark,
  .error {
    color: #e5484d;
    opacity: 1;
  }
</style>
