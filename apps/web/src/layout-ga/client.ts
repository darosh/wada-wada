// The page's side of the search: starts the worker and turns what it says into a state.
import type { ConfigOverride, Layout, Problem } from '@wada-wada/layout-ga'
import type { FromWorker, ToWorker } from './worker.ts'

export interface Optimization {
  generation: number
  generations: number
  /** 0 to 1. */
  progress: number
  /** The best of all generations, and the cost of the layout the search began from. */
  overall: Layout
  from: number
  /** Milliseconds since it started. */
  elapsed: number
  /** The generation that `overall` is from. */
  found: number
  done: boolean
  error?: string
}

export interface Running {
  /** Ends it, and takes the worker down. */
  cancel(): void
}

export function optimizeLayout(
  problem: Problem,
  update: (state: Optimization) => void,
  config?: ConfigOverride,
): Running {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  // a Worker has no target origin, that is for windows
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  const send = (message: ToWorker) => worker.postMessage(message)
  let state: Optimization | undefined
  const began = performance.now()
  const emit = (change: Partial<Optimization>) => {
    if (state) update((state = { ...state, elapsed: performance.now() - began, ...change }))
  }
  worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
    switch (data.type) {
      case 'best':
        // the first is the start
        if (!state)
          state = {
            generation: 0,
            generations: 0,
            progress: 0,
            overall: data.layout,
            from: data.layout.cost,
            elapsed: 0,
            found: 0,
            done: false,
          }
        emit({ overall: data.layout, found: data.generation })
        break
      case 'generation':
        emit({
          generation: data.generation,
          generations: data.generations,
          progress: data.progress,
        })
        break
      case 'done':
        emit({ overall: data.overall, generation: data.generation, progress: 1, done: true })
        worker.terminate()
        break
      case 'error':
        emit({ error: data.message, done: true })
        worker.terminate()
        break
    }
  })
  worker.addEventListener('error', (event) => {
    emit({ error: `the search failed: ${event.message}`, done: true })
    worker.terminate()
  })
  send({ type: 'start', problem, config })
  return { cancel: () => worker.terminate() }
}
