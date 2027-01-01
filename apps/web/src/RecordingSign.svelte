<script lang="ts">
  import { SHAPES, type Shape } from './capture.ts'
  import type { SignTake } from './recorder-sign.svelte.ts'
  import type { Recording } from './recording.svelte.ts'

  /**
   * The sign of a recording in the top left, by the editor button: not on the canvas, so not in the file.
   * The takes of stream outs and of recorders of the code add their own text, and show on their own when there is no global one.
   */
  let {
    recording,
    shape,
    left,
    takes = [],
    offline,
    render,
  }: {
    recording: Recording
    shape: Shape
    left: number
    takes?: SignTake[]
    /** A render of the code, offline: the sign counts its seconds, which are not those of the clock. */
    offline?: { seconds: number } | undefined
    /** A render of a video: how far it is, and how long, in seconds of the video. */
    render?: { seconds: number; total: number } | undefined
  } = $props()
  const clock = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  /** What takes of stream outs and of recorders of the code say, after the global take. */
  const outs = $derived([
    ...Object.values(recording.streams.seconds).map((seconds) => `stream out ${clock(seconds)}`),
    // the takes of a render are counted in its seconds, not those of the clock: the total says them
    ...(offline ? [] : takes.map((take) => `${take.name} ${clock(take.seconds)}`)),
  ])
</script>

{#if recording.phase !== 'idle' || recording.note || outs.length || offline || render}
  <div class="recording" data-recording={recording.phase} style:left="{left}px">
    {#if recording.phase === 'armed'}
      <span class="dot hollow"></span>REC armed,
      {recording.mode === 'video' ? SHAPES[shape].width + '×' + SHAPES[shape].height : 'sound'}
    {:else if recording.phase === 'on'}
      <span class="dot"></span>REC {Math.floor(recording.seconds / 60)}:{String(
        recording.seconds % 60,
      ).padStart(2, '0')}
    {:else if recording.phase === 'saving'}
      saving…
    {:else if recording.note}
      {recording.note}
    {/if}
    {#if render}
      <span class="dot"></span>REC render {clock(Math.floor(render.seconds))} /
      {clock(Math.ceil(render.total))}
    {:else if offline}
      {#if recording.phase === 'on' || recording.phase === 'armed'}
        <span class="more">+</span>
      {:else}
        <span class="dot"></span>REC
      {/if}
      offline {clock(Math.floor(offline.seconds))}
    {/if}
    {#each outs as text, i (i)}
      {#if i || offline || render || recording.phase === 'on' || recording.phase === 'armed'}
        <span class="more">+</span>
      {:else}
        <span class="dot"></span>REC
      {/if}
      {text}
    {/each}
  </div>
{/if}

<style>
  .recording {
    position: fixed;
    top: 12px;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    font: inherit;
    font-size: 12px;
    line-height: 1;
    letter-spacing: inherit;
    color: var(--text);
    /* it is over the picture, which can be of any colour */
    text-shadow: 0 0 3px var(--page-bg);
    pointer-events: none;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--rec);
    margin-top: 2px;
  }
  .dot.hollow {
    background: none;
    box-shadow: inset 0 0 0 1.5px var(--rec);
  }
</style>
