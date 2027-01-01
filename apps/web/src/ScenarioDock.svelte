<script lang="ts">
  // The scenario panel, and what is there while it is closed: the run of a scenario, and the recorder.
  import { parse, type RunResult, type Scenario } from '@wada-wada/scenario'
  import type { RenderHooks } from './render/renderer.ts'
  import { packText, unpackText } from './share/share.ts'
  import { onDestroy, tick, untrack } from 'svelte'
  import ScenarioPanel, { SPEEDS } from './ScenarioPanel.svelte'
  import { copyLink } from './browser.ts'
  import type { ScenarioConsole } from './agent/index.ts'
  import { pageActions, type PageParts } from './scenario/page.ts'
  import { createPlayer, type PlayerPage } from './scenario/play.ts'
  import type { Recorder } from './scenario/recorder.ts'

  interface Props {
    page: Omit<PlayerPage, 'page'> & { host: PageParts }
    recorder: Recorder
    /** The code is shown: the recorder is told of it. */
    editing: boolean
    /** The theme and the info are recorded when they change. */
    theme: string
    info: boolean
    debug: boolean
    /** The colour of an error, of the theme. */
    error: string
    /** Puts a message on the page, or takes it away when empty: how a run ended. */
    say: (message: string) => void
    /** Renders the scenario as a video, and whether a render is on. */
    onrender: () => void
    rendering: boolean
  }
  let { page, recorder, editing, theme, info, debug, error, say, onrender, rendering }: Props =
    $props()

  $effect(() => {
    const action = editing ? 'open editor' : 'close editor'
    untrack(() => recorder.ui(action))
  })

  $effect(() => {
    const name = theme
    untrack(() => recorder.page({ do: 'theme', name }))
  })

  $effect(() => {
    const show = info
    untrack(() => recorder.page({ do: 'info', show }))
  })

  $effect(() => {
    const show = debug
    untrack(() => recorder.page({ do: 'debug', show }))
  })

  let shown = $state(false)
  /** The text of the panel: kept while it is closed. */
  let text = $state('')
  // the page is the same one for as long as it is there
  const play = createPlayer(
    untrack(() => ({
      ...page,
      page: pageActions({
        ...page.host,
        // what is over the picture is gone while a shot is taken; the code is as the scenario has it
        async bare() {
          page.host.hush()
          document.body.dataset.shot = ''
          await tick()
          return () => void delete document.body.dataset.shot
        },
      }),
    })),
  )

  let speed = $state(SPEEDS.indexOf(1))
  let link = $state('')
  let running = $state.raw<AbortController>()
  /** The line that runs now. */
  let line = $state('')
  let problem = $state('')
  let recorded = $state(false)
  untrack(() => recorder).changed = (on) => (recorded = on)
  /** The text is that of the recording while it goes on: at most once for a frame. */
  let frame = 0
  untrack(() => recorder).grown = () => {
    if (!recorded || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (recorded) text = recorder.view()
    })
  }

  /** The button of the panel: a recording that ends is put in its text. */
  function record() {
    if (!recorded) return recorder.record()
    text = recorder.stop()
    problem = ''
  }

  /** Copies a link that opens the app with this text in the panel. */
  async function share() {
    const made = await copyLink(packText(text).then((packed) => `scenario=${packed}`))
    link = made.link
    say(made.copied ? 'Scenario link copied' : 'The scenario link is in the address bar')
  }

  /** The note of the page while a scenario runs or is recorded: one, or none. */
  export function notes() {
    return running ? [line] : recorded ? ['Recording a scenario'] : []
  }

  /** The scenario of the panel for a render: none when the panel is empty, or why it does not read. */
  export function scenarioOf(): { scenario?: Scenario; problem?: string } {
    if (!text.trim()) return {}
    const parsed = parse(text)
    if (parsed.ok) return { scenario: parsed.scenario }
    return { problem: parsed.errors.map((e) => `line ${e.line}: ${e.message}`).join('\n') }
  }

  /** Acts out a scenario for a render of a video: its `run`, its `stop` and its waits are the render's. */
  export function playRender(scenario: Scenario, hooks: RenderHooks, signal: AbortSignal) {
    return play(scenario, { signal }, hooks)
  }

  function start() {
    return void go(text, () => SPEEDS[speed]!)
  }

  /** Plays a text, and says how it ended on the page: the panel's button, and the console. */
  async function go(source: string, speedOf: () => number): Promise<RunResult> {
    const parsed = parse(source)
    problem = parsed.ok ? '' : parsed.errors.map((e) => `line ${e.line}: ${e.message}`).join('\n')
    if (!parsed.ok)
      return { ok: false, line: parsed.errors[0]!.line, message: parsed.errors[0]!.message }
    const lines = source.split(/\r?\n/)
    const controller = (running = new AbortController())
    line = 'Scenario'
    say('')
    try {
      const result = await play(parsed.scenario, {
        speed: speedOf,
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
      return result
    } catch (thrown) {
      say(`Scenario: ${String(thrown)}`)
      return { ok: false, line: 0, message: String(thrown) }
    } finally {
      running = undefined
      // what a scenario pinned is let go: the HUD goes on as the user's doing
      page.host.hud(undefined)
      // a take that is on is ended with the run
      void page.host.record('stop')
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
    unpackText(packed).then(open, () => say('This scenario link cannot be read'))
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
      play: (source, options) => go(source, () => options?.speed ?? 1),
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
    onrender={() => onrender()}
    {rendering}
    onshare={share}
    onrecord={record}
    onstop={() => running?.abort()}
    onclose={() => (shown = false)}
  />
{/if}
