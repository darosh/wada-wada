<script lang="ts">
  // What happens to a dropped MIDI file, stage by stage, and what came of it.
  import { duration, eta } from './eta.ts'
  import { STAGES, type ImportState } from './client.ts'

  interface Props {
    state: ImportState
    /** How many clips were written to the code, once they were. */
    written?: number
    /** Why they could not be, from the workspace. */
    refused?: string
    back: string
    text: string
    line: string
    accent: string
    oncancel: () => void
    onclose: () => void
  }
  let { state, written, refused, back, text, line, accent, oncancel, onclose }: Props = $props()

  const LABELS = {
    read: 'Read the file',
    split: 'Split into tracks and channels',
    convert: 'Convert to notes in bars',
    optimize: 'Find the repeats',
    write: 'Write the code',
  } as const

  const running = $derived(!state.result && !state.error && !state.cancelled)
  const kilobytes = $derived(Math.max(1, Math.round(state.file.size / 1024)))

  /** A stage is done when a later one began, or when all of it is done. */
  const finished = (stage: (typeof STAGES)[number]) => {
    const found = state.stages[stage]
    return !!found && found.done >= found.total
  }
  const left = (stage: (typeof STAGES)[number]) => {
    const found = state.stages[stage]
    if (!found || found.done >= found.total) return undefined
    return eta(found.done, found.total, found.ms - found.from)
  }
  const percent = (stage: (typeof STAGES)[number]) => {
    const found = state.stages[stage]
    return found && found.total ? Math.round((100 * found.done) / found.total) : 0
  }
</script>

<div
  class="card"
  role="dialog"
  aria-label="MIDI import"
  data-import
  style:--back={back}
  style:--text={text}
  style:--line={line}
  style:--accent={accent}
>
  <header>
    <strong title={state.file.name}>{state.file.name}</strong>
    <span class="dim">{kilobytes} kB</span>
  </header>

  <ol>
    <li class="done" data-stage="dropped"><span class="mark">✓</span> Dropped</li>
    {#each STAGES as stage (stage)}
      {@const isDone = finished(stage)}
      {@const isNow = state.current === stage}
      {@const remaining = left(stage)}
      <li class:done={isDone} class:now={isNow} data-stage={stage} data-done={isDone}>
        <span class="mark">{isDone ? '✓' : isNow ? '…' : '·'}</span>
        {LABELS[stage]}
        {#if isNow && state.stages[stage]!.total > 1}
          <span class="dim">
            {percent(stage)}%{remaining !== undefined ? `, ${duration(remaining)} left` : ''}
          </span>
          <div class="bar" aria-hidden="true"><i style:width="{percent(stage)}%"></i></div>
        {/if}
        {#if isNow && stage === 'optimize' && state.clip}<span class="dim clip">
            {state.clip}
          </span>{/if}
      </li>
    {/each}
  </ol>

  {#if state.error}<p class="problem" data-problem>{state.error}</p>{/if}
  {#if state.cancelled}<p class="problem" data-cancelled>Cancelled. Nothing was changed.</p>{/if}

  {#if state.result}
    {@const { result } = state}
    <p class="dim">
      {result.meter}, {Math.round(result.bpm * 10) / 10} bpm: {result.clips.length}
      clip{result.clips.length === 1 ? '' : 's'}
    </p>
    <table data-clips>
      <thead>
        <tr><th>clip</th><th>notes</th><th>bars</th><th>characters</th><th>kept</th></tr>
      </thead>
      <tbody>
        {#each result.clips as clip (clip.name + clip.channel)}
          <tr>
            <td title={clip.name}>{clip.name}</td>
            <td>{clip.notes}</td>
            <td>{clip.bars}</td>
            <td>{clip.chars.before} → {clip.chars.after}</td>
            <td>{Math.round(clip.fidelity * 100)}%</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#each result.warnings as warning (warning)}<p class="warn">{warning}</p>{/each}
    <p class="dim">Not imported: {result.dropped.join(', ')}.</p>
    {#if written !== undefined}
      <p data-written>
        Added {written} clip{written === 1 ? '' : 's'} to the code. They start with the next cycle; stop
        them in the 3D view, and turn voiceGain down if it is too loud.
      </p>
    {/if}
    {#if refused}<p class="problem" data-problem>Not added: {refused}</p>{/if}
  {/if}

  <footer>
    {#if running}
      <button onclick={oncancel} data-action="import-cancel">Cancel</button>
    {:else}
      <button onclick={onclose} data-action="import-close">Close</button>
    {/if}
  </footer>
</div>

<style>
  .card {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(380px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow: auto;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--back);
    color: var(--text);
    font-size: 13px;
    letter-spacing: 0;
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  header strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 6px;
    padding: 2px 0;
    opacity: 0.55;
  }
  li.done,
  li.now {
    opacity: 1;
  }
  .mark {
    width: 1em;
    color: var(--accent);
    text-align: center;
  }
  .bar {
    flex-basis: 100%;
    height: 4px;
    margin: 3px 0 0 1.4em;
    border-radius: 2px;
    background: var(--line);
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--accent);
    transition: width 0.15s;
  }
  .dim {
    opacity: 0.65;
  }
  .clip {
    flex-basis: 100%;
    margin-left: 1.4em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  p {
    margin: 0;
  }
  .problem,
  .warn {
    color: var(--accent);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th {
    font-weight: normal;
    opacity: 0.65;
    text-align: left;
  }
  td,
  th {
    padding: 1px 6px 1px 0;
    white-space: nowrap;
  }
  td:first-child {
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  footer {
    display: flex;
    justify-content: flex-end;
  }
  button {
    padding: 3px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: transparent;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
</style>
