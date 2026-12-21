<script lang="ts">
  // The scenario panel, and what is there while it is closed: the run of a scenario, and the recorder.
  import { packScenario, parse, unpackScenario } from '@wada-wada/scenario'
  import { onDestroy, untrack } from 'svelte'
  import ScenarioPanel, { SPEEDS } from './ScenarioPanel.svelte'
  import type { ScenarioConsole } from './agent/index.ts'
  import { createPlayer, type PlayerPage } from './scenario/play.ts'
  import type { Recorder } from './scenario/recorder.ts'

  interface Props {
    page: PlayerPage
    recorder: Recorder
    /** The code is shown: the recorder is told of it. */
    editing: boolean
    /** The colour of an error, of the theme. */
    error: string
    /** Puts a message on the page, or takes it away when empty: how a run ended. */
    say: (message: string) => void
  }
  let { page, recorder, editing, error, say }: Props = $props()

  $effect(() => {
    const action = editing ? 'open editor' : 'close editor'
    untrack(() => recorder.ui(action))
  })

  let shown = $state(false)
  /** The text of the panel: kept while it is closed. */
  let text = $state('')
  // the page is the same one for as long as it is there
  const play = createPlayer(untrack(() => page))

  let speed = $state(SPEEDS.indexOf(1))
  let link = $state('')
  let running = $state.raw<AbortController>()
  /** The line that runs now. */
  let line = $state('')
  let problem = $state('')
  let recorded = $state(false)
  untrack(() => recorder).changed = (on) => (recorded = on)

  /** The button of the panel: a recording that ends is put in its text. */
  function record() {
    if (!recorded) return recorder.record()
    text = recorder.stop()
    problem = ''
  }

  /** Copies a link that opens the app with this text in the panel. */
  async function share() {
    const url = packScenario(text).then(
      (packed) => `${location.origin}${location.pathname}${location.search}#scenario=${packed}`,
    )
    try {
      // the clipboard is asked at once, with a promise: Safari allows it only in the click itself
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': url.then((u) => new Blob([u], { type: 'text/plain' })),
        }),
      ])
      link = await url
      say('Scenario link copied')
    } catch {
      // no clipboard, as over http: the address bar has it, to be copied from there
      link = await url
      history.replaceState(null, '', link)
      say('The scenario link is in the address bar')
    }
  }

  /** The note of the page while a scenario runs or is recorded: one, or none. */
  export function notes() {
    return running ? [line] : recorded ? ['Recording a scenario'] : []
  }

  async function start() {
    const parsed = parse(text)
    problem = parsed.ok ? '' : parsed.errors.map((e) => `line ${e.line}: ${e.message}`).join('\n')
    if (!parsed.ok) return
    const lines = text.split(/\r?\n/)
    const controller = (running = new AbortController())
    line = 'Scenario'
    say('')
    try {
      const result = await play(parsed.scenario, {
        speed: () => SPEEDS[speed]!,
        signal: controller.signal,
        onLine: (c) => (line = `line ${c.line}: ${lines[c.line - 1]!.trim()}`),
      })
      say(
        result.ok
          ? 'Scenario passed'
          : result.aborted
            ? 'Scenario stopped'
            : `Scenario, line ${result.line}: ${result.message}`,
      )
    } catch (thrown) {
      say(`Scenario: ${String(thrown)}`)
    } finally {
      running = undefined
    }
  }

  onDestroy(() => running?.abort())

  /** Shows the panel, with a text when one is given. */
  export function open(next?: string) {
    if (next) text = next
    shown = true
  }

  /** The panel, or away with it. */
  export function toggle() {
    shown = !shown
  }

  /**
   * Shows the panel with the scenario of the address, when it has one. It is not run: that is for
   * the user to do.
   */
  export function openLinked() {
    const packed = /^#scenario=(.*)$/.exec(location.hash)?.[1]
    if (packed === undefined) return false
    unpackScenario(packed).then(open, () => say('This scenario link cannot be read'))
    return true
  }

  /** A text of the console, printed and given back, to be read or copied. */
  const print = (out: string) => {
    console.log(out || 'nothing is recorded: wada.scenario.record()')
    return out
  }

  /** What `window.wada.scenario` offers. */
  export function scenarioConsole(): ScenarioConsole {
    return {
      record() {
        recorder.record()
        console.log('recording: wada.scenario.stop() ends it')
      },
      stop: () => print(recorder.stop()),
      view: () => print(recorder.view()),
      open: () => open(recorder.view()),
    }
  }
</script>

{#if shown}
  <ScenarioPanel
    bind:text
    bind:speed
    {link}
    running={!!running}
    recording={recorded}
    {problem}
    {error}
    onrun={start}
    onshare={share}
    onrecord={record}
    onstop={() => running?.abort()}
    onclose={() => (shown = false)}
  />
{/if}
