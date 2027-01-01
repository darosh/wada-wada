<script module lang="ts">
  /** What the slider goes through. At the last, there is no waiting at all. */
  export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, Infinity]
</script>

<script lang="ts">
  // Run > Scenario…: a scenario is pasted here, or recorded. It floats, so the patch is seen. Neither
  // the run nor the recording is its own: they go on when the panel is closed.
  import Panel from './Panel.svelte'

  interface Props {
    text: string
    /** The speed as the slider has it: a place in `SPEEDS`. */
    speed: number
    /** The link that Share made last, or empty. */
    link: string
    running: boolean
    recording: boolean
    /** Why the text cannot be run, or empty. */
    problem: string
    /** The colour of an error, of the theme. */
    error: string
    onrun: () => void
    /** Renders the scenario as a video. */
    onrender: () => void
    /** A render is on. */
    rendering: boolean
    onshare: () => void
    onrecord: () => void
    onstop: () => void
    onclose: () => void
  }
  let {
    text = $bindable(),
    speed = $bindable(),
    link,
    running,
    recording,
    problem,
    error,
    onrun,
    onrender,
    rendering,
    onshare,
    onrecord,
    onstop,
    onclose,
  }: Props = $props()

  let area = $state<HTMLTextAreaElement>()
  // a recording adds its lines at the end: the text glides to the last of them
  $effect(() => {
    void text
    if (recording) area?.scrollTo({ top: area.scrollHeight, behavior: 'smooth' })
  })
</script>

<Panel
  id="scenario"
  title="Scenario"
  {onclose}
  data-scenario
  data-link={link || undefined}
  style="--error: {error}"
>
  <textarea
    bind:this={area}
    bind:value={text}
    readonly={running || recording}
    spellcheck="false"
    placeholder="Paste a scenario here"
  ></textarea>
  <footer>
    <button class="go" data-scenario-record disabled={running} onclick={onrecord}>
      {recording ? 'Stop recording' : 'Record'}
    </button>
    <button class="go" data-scenario-share disabled={!text.trim()} onclick={onshare}>Share</button>
    <label>
      speed
      <input type="range" min="0" max={SPEEDS.length - 1} step="1" bind:value={speed} />
      <span class="speed">
        {SPEEDS[speed] === Infinity ? 'FULL' : `${String(SPEEDS[speed]).replace(/^0/, '')}×`}
      </span>
    </label>
    {#if running}
      <button class="go" data-scenario-run onclick={onstop}>Stop</button>
    {:else}
      <button class="go" data-scenario-render disabled={rendering} onclick={onrender}>
        Render
      </button>
      <button class="go" data-scenario-run disabled={!text.trim()} onclick={onrun}>Run</button>
    {/if}
  </footer>
  {#if problem}<p data-scenario-status>{problem}</p>{/if}
</Panel>

<style>
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  /* Record and Share to the left, the speed and Run to the right. The slider gives way. */
  footer label {
    flex: 1;
    justify-content: flex-end;
    min-width: 0;
  }
  textarea {
    height: 40vh;
    min-height: 0;
    resize: vertical;
    padding: 6px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font:
      12px/1.5 ui-monospace,
      monospace;
    letter-spacing: 0;
    white-space: pre;
  }
  textarea::placeholder,
  label {
    color: var(--text-dim);
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
  }
  input {
    flex: 0 1 96px;
    min-width: 0;
    accent-color: var(--text-dim);
  }
  .speed {
    min-width: 32px;
  }
  button {
    padding: 4px 8px;
    border: none;
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    white-space: nowrap;
    cursor: pointer;
  }
  .go {
    min-width: 64px;
    border: 1px solid var(--menu-rule);
  }
  button:hover:not(:disabled) {
    background: var(--row-hover);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  p {
    margin: 0;
    padding: 0 4px;
    overflow: auto;
    color: var(--error);
    font-size: 11px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
