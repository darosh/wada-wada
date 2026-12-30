<script lang="ts">
  // What happens to a dropped MIDI file, stage by stage, and what came of it.
  import { duration, eta } from './eta.ts'
  import { STAGES, type ImportState } from './client.ts'
  import Panel from '../Panel.svelte'

  interface Props {
    state: ImportState
    /** How many clips were written to the code, once they were. */
    written?: number
    /** Why they could not be, from the workspace. */
    refused?: string
    oncancel: () => void
    onclose: () => void
  }
  let { state, written, refused, oncancel, onclose }: Props = $props()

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

<Panel
  id="midi-import"
  width={380}
  title={state.file.name}
  onclose={running ? oncancel : onclose}
  data-import
>
  <div class="body">
    <p class="dim">{kilobytes} kB</p>

    <ol>
      <li class="done" data-stage="dropped"><span class="mark">✓</span> Dropped</li>
      {#each STAGES as stage (stage)}
        {const isDone = $derived(finished(stage))}
        {const isNow = $derived(state.current === stage)}
        {const remaining = $derived(left(stage))}
        <li class={{ done: isDone, now: isNow }} data-stage={stage} data-done={isDone}>
          <span class="mark">{isDone ? '✓' : isNow ? '…' : '·'}</span>
          {LABELS[stage]}
          {#if isNow && state.stages[stage]!.total > 1}
            <span class="dim">
              {percent(stage)}%{remaining !== undefined ? `, ${duration(remaining)} left` : ''}
            </span>
            <div class="bar" aria-hidden="true"><i style:width="{percent(stage)}%"></i></div>
          {/if}
          {#if isNow && stage === 'optimize' && state.clip}
            <span class="dim clip">
              {state.clip}
            </span>
          {/if}
        </li>
      {/each}
    </ol>

    {#if state.error}<p class="problem" data-problem>{state.error}</p>{/if}
    {#if state.cancelled}<p class="problem" data-cancelled>Cancelled. Nothing was changed.</p>{/if}

    {#if state.result}
      {const result = $derived(state.result!)}
      <p class="dim">
        {result.meter}, {Math.round(result.bpm * 10) / 10} bpm: {result.clips.length} clip{result
          .clips.length === 1
          ? ''
          : 's'}
      </p>
      <table data-clips>
        <thead>
          <tr>
            <th>clip</th>
            <th>notes</th>
            <th>bars</th>
            <th>characters</th>
            <th>kept</th>
          </tr>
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
          Added {written} clip{written === 1 ? '' : 's'} to the code. They start with the next
          cycle; stop them in the 3D view, and turn voiceGain down if it is too loud.
        </p>
      {/if}
      {#if refused}<p class="problem" data-problem>Not added: {refused}</p>{/if}
    {/if}
  </div>

  <footer>
    {#if running}
      <button onclick={oncancel} data-action="import-cancel">Cancel</button>
    {:else}
      <button onclick={onclose} data-action="import-close">Close</button>
    {/if}
  </footer>
</Panel>

<style>
  .body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow: auto;
    padding: 0 4px 4px;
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
    color: var(--text);
    text-align: center;
  }
  .bar {
    flex-basis: 100%;
    height: 4px;
    margin: 3px 0 0 1.4em;
    border-radius: 2px;
    background: var(--menu-rule);
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--text);
    transition: width 0.15s;
  }
  .dim {
    color: var(--text-dim);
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
    color: var(--text);
    font-weight: 600;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th {
    font-weight: normal;
    color: var(--text-dim);
    text-align: left;
  }
  td,
  th {
    padding: 1px 6px 1px 0;
    white-space: nowrap;
  }
  td:not(:first-child),
  th:not(:first-child) {
    padding-left: 12px;
    text-align: right;
  }
  td:last-child,
  th:last-child {
    padding-right: 0;
  }
  td:first-child {
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    padding: 0 4px 4px;
  }
  button {
    padding: 3px 12px;
    border: 1px solid var(--menu-rule);
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
</style>
