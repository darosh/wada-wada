// The render of a video that the user started in the app: what it says of itself while it goes on, and what it is made of.
import type { Scenario } from '@wada-wada/scenario'
import { save, SHAPES, type FrameRate, type Shape } from '../capture.ts'
import type { Session } from '../session.svelte.ts'
import { planOf } from './plan.ts'
import { renderVideo, type RenderDeps, type RenderHooks, type RenderView } from './renderer.ts'

/** What the app says of itself, at the time of the render. */
export interface VideoRenderNow {
  session: Session
  view: () => RenderView | undefined
  /** The scenario panel: its scenario (none when it is empty, or why it does not read), and acting one out. */
  panel: () =>
    | {
        scenarioOf(): { scenario?: Scenario; problem?: string }
        playRender(
          scenario: Scenario,
          hooks: RenderHooks,
          signal: AbortSignal,
        ): ReturnType<RenderDeps['play']>
      }
    | undefined
  /** The code that is open, and what the file is called. */
  code: () => string
  name: () => string
  /** What the user chose: the shape and rate of the picture, the fade, and the default length. */
  choice: () => { shape: Shape; fps: FrameRate; fadeOut: boolean; seconds: number }
  say: (message: string) => void
}

export class VideoRender {
  /** How far a render that is on is, and how long, in seconds of the video. */
  progress = $state<{ seconds: number; total: number }>()
  #control: AbortController | undefined
  readonly #now: VideoRenderNow

  constructor(now: VideoRenderNow) {
    this.#now = now
  }

  get on() {
    return !!this.progress
  }

  /** Ends the render that is on: nothing is saved. */
  stop() {
    this.#control?.abort()
  }

  /**
   * Renders the scenario of the panel (view only after `run`), or the patch for the default length. Frame by frame, so that it takes
   * as long as it takes. Says how it ended on the page.
   */
  async start() {
    const now = this.#now
    if (this.progress) return
    if (!now.view()?.canvas()) return now.say('Render: there is no 3D view')
    const { scenario, problem } = now.panel()?.scenarioOf() ?? {}
    if (problem) return now.say(`Scenario: ${problem}`)
    const plan = planOf(scenario, now.choice().seconds)
    const [refused] = plan.refused
    if (refused) return now.say(`Scenario, line ${refused.line}: ${refused.message}`)
    const controller = (this.#control = new AbortController())
    this.progress = { seconds: 0, total: plan.seconds }
    now.say('')
    try {
      const name = await renderVideo(
        {
          session: now.session,
          view: now.view,
          code: now.code,
          shape: SHAPES[now.choice().shape],
          fps: now.choice().fps,
          fadeOut: now.choice().fadeOut,
          play: (found, hooks) => now.panel()!.playRender(found, hooks, controller.signal),
          feed: () => {},
          save: (blob) => save(blob, 'mp4', now.name()),
          onProgress: (seconds, total) => (this.progress = { seconds, total }),
          signal: controller.signal,
        },
        plan,
      )
      now.say(name ? `Rendered ${name}` : 'Render stopped')
    } catch (error) {
      now.say(`Render: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      this.progress = undefined
      this.#control = undefined
    }
  }
}
