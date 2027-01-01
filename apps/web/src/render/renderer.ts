// A video of a patch, made offline: the page owns the clock. For each frame it steps the sound of the render to that time, reads what the
// patch does, lets the scenario do what is due, draws the view by one frame and gives the picture to the encoder at exactly
// `n / fps`. See docs/superpowers/specs/2027-01-01-offline-video-design.md.
import type { RunResult, Scenario } from '@wada-wada/scenario'
import { flushSync } from 'svelte'
import { bufferOf, fadeBlocks, FADE, FADE_OUT, openVideo } from '../capture.ts'
import type { Session } from '../session.svelte.ts'
import { RenderClock } from './clock.ts'
import type { RenderPlan } from './plan.ts'

/** What a render needs of the 3D view (`View3d` has it). */
export interface RenderView {
  beginRender(shape: { width: number; height: number }, fps: number): Promise<void>
  renderFrame(): HTMLCanvasElement | undefined
  endRender(): void
  canvas(): HTMLCanvasElement | undefined
}

/** What the scenario's `run` and `stop` are, and its `wait`: a render has its own. */
export interface RenderHooks {
  sleep: (ms: number) => Promise<void>
  /** The `run` of the scenario: starts the render. */
  run: () => Promise<void>
  /** The `stop` of it. */
  stop: () => void
}

export interface RenderDeps {
  session: Session
  view: () => RenderView | undefined
  /** The text to run: what the document is when the scenario's `run` comes. */
  code: () => string
  shape: { width: number; height: number }
  fps: number
  /** The sound ends with a long fade. */
  fadeOut: boolean
  /** Plays the scenario with these hooks in place of its run, its stop and its waits. */
  play: (scenario: Scenario, hooks: RenderHooks) => Promise<RunResult>
  /** Puts what the page knows of the time into the view, before a frame is drawn: what the patch does. */
  feed: () => void
  /** Gives the file: saves it and says its name. */
  save: (blob: Blob) => string
  onProgress: (seconds: number, total: number) => void
  signal: AbortSignal
}

/** Says why a render could not be made. */
export class RenderRefused extends Error {}

/**
 * Renders the plan. Gives the name of the file, or nothing when it was stopped; throws `RenderRefused` with why it could not be made
 * (a scenario that failed, a patch that cannot be rendered, a browser that cannot encode).
 */
export async function renderVideo(deps: RenderDeps, plan: RenderPlan): Promise<string | undefined> {
  const { session, fps, shape, signal } = deps
  const clock = new RenderClock()
  const total = Math.ceil(plan.seconds * fps)
  let loop: Promise<string | undefined> | undefined
  let failure: unknown

  const cleanUp = () => {
    deps.view()?.endRender()
    session.render = false
    session.stop()
    session.rendering = undefined
  }

  const frames = async (): Promise<string | undefined> => {
    const view = deps.view()
    if (!view) throw new RenderRefused('there is no 3D view to render')
    await view.beginRender(shape, fps)
    const canvas = view.canvas()
    if (!canvas) throw new RenderRefused('there is no 3D view to render')
    const { rate } = (await session.record('drain')) ?? { rate: 44100 }
    const file = await openVideo(canvas, rate, fps)
    const kept: Float32Array[] = []
    const drain = async () => {
      const heard = await session.record('drain')
      if (heard) kept.push(...heard.chunks)
    }
    try {
      for (let n = 0; n < total; n++) {
        if (signal.aborted) return await stopped(file.output)
        const time = n / fps
        await session.advance(time)
        await session.poll()
        await clock.tick(time)
        if (!session.playing)
          throw new RenderRefused(session.errors.join('\n') || 'the render ended')
        flushSync()
        deps.feed()
        view.renderFrame()
        await file.picture.add(time, 1 / fps)
        if (n % 15 === 0) await drain()
        deps.onProgress(time, plan.seconds)
      }
      // the sound is as long as the picture: what comes after the last frame is cut
      await session.advance(total / fps)
      const last = await session.record('stop')
      if (last) kept.push(...last.chunks)
      if (signal.aborted) return await stopped(file.output)
      file.picture.close()
      const frames = Math.round((total / fps) * rate)
      trim(kept, frames)
      fadeBlocks(kept, rate, deps.fadeOut ? FADE_OUT : FADE)
      for (const block of kept) await file.sound.add(bufferOf(block, rate))
      file.sound.close()
      await file.output.finalize()
      const buffer = file.output.target.buffer
      if (!buffer) throw new RenderRefused('the encoder made no file')
      return deps.save(new Blob([buffer], { type: 'video/mp4' }))
    } catch (error) {
      await file.output.cancel().catch(() => {})
      throw error
    } finally {
      clock.finish()
    }
  }

  const hooks: RenderHooks = {
    // a wait before the run has no frames to wait for
    sleep: (ms) => (loop ? clock.sleep(ms) : Promise.resolve()),
    async run() {
      session.render = true
      await session.run(deps.code())
      if (!session.playing)
        throw new RenderRefused(session.errors.join('\n') || 'the code did not render')
      loop = frames()
      // an error of the loop is the render's, not the scenario's
      loop.catch((error) => {
        failure = error
        clock.finish()
      })
    },
    stop: () => {},
  }

  try {
    const played = await deps.play(plan.scenario, hooks)
    if (!played.ok && !played.aborted && !failure)
      throw new RenderRefused(`the scenario, line ${played.line}: ${played.message}`)
    const name = loop ? await loop.catch(() => undefined) : undefined
    if (failure) throw failure
    return signal.aborted ? undefined : name
  } finally {
    cleanUp()
  }
}

/** A render that was stopped: the file that was begun is thrown away. */
async function stopped(output: { cancel(): Promise<void> }) {
  await output.cancel().catch(() => {})
  return undefined
}

/** Cuts the blocks (left and right alternating) to `frames` frames, in place. */
export function trim(blocks: Float32Array[], frames: number) {
  let left = frames * 2
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!
    if (left <= 0) {
      blocks.length = i
      return
    }
    if (block.length > left) blocks[i] = block.slice(0, left)
    left -= block.length
  }
}
