// Runs the search off the page, and tells how it goes about thirty times a second.
import { evolve, type ConfigOverride, type Layout, type Problem } from '@wada-wada/layout-ga'

export type ToWorker =
  | { type: 'start'; problem: Problem; config?: ConfigOverride }
  | { type: 'stop' }
export type FromWorker =
  | {
      type: 'generation'
      generation: number
      generations: number
      progress: number
    }
  /** A better layout than any before. */
  | { type: 'best'; generation: number; layout: Layout }
  | { type: 'done'; generation: number; overall: Layout; stopped: boolean }
  | { type: 'error'; message: string }

/** How long it runs before it tells, and lets a message come in. */
const SLICE_MS = 30

let stopped = false
const post = (message: FromWorker) => postMessage(message)
const pause = () => new Promise<void>((resolve) => setTimeout(resolve))

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'stop') {
    stopped = true
    return
  }
  try {
    const evolution = evolve(data.problem, data.config)
    post({ type: 'best', generation: 0, layout: evolution.overall() })
    let generation = 0
    while (!evolution.done && !stopped) {
      const until = performance.now() + SLICE_MS
      let improved = false
      let step
      do {
        step = evolution.step()
        improved ||= step.improved
      } while (!step.done && performance.now() < until)
      generation = step.generation
      post({
        type: 'generation',
        generation,
        generations: step.generations,
        progress: step.progress,
      })
      if (improved) post({ type: 'best', generation, layout: step.overall })
      await pause()
    }
    post({ type: 'done', generation, overall: evolution.overall(), stopped })
  } catch (error) {
    post({ type: 'error', message: `the search failed: ${(error as Error).message}` })
  }
})
