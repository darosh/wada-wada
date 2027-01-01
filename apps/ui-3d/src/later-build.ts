// A build that takes long is done after the picture shows the change that asked for it, and in
// slices, so that pictures are drawn between them and what animates on the page goes on: the one
// who asked is told that it goes on, and a key that is pressed is answered at once.

import { renderMode } from './render-mode.ts'
import type { Steps } from './tech/steps.ts'

/** How long a slice of work may take before a picture is let through, in ms. */
const SLICE = 5

/** Takes the work to after the next picture. */
const afterPaint = (work: () => void) => requestAnimationFrame(() => setTimeout(work, 0))

/**
 * Runs the steps of `build` after a picture was drawn, in slices, once for however often it is
 * asked meanwhile. `waiting` is told when it starts and when it is over. `before` runs at once,
 * to clear what is stale. `wanted` is asked between slices: a build that is not any more stops.
 */
export function laterBuild({
  before,
  build,
  done,
  waiting,
  wanted,
}: {
  before: () => void
  build: () => Steps
  done: (finished: boolean) => void
  waiting?: (on: boolean) => void
  wanted: () => boolean
}) {
  let asked = false
  const end = (finished: boolean) => {
    asked = false
    waiting?.(false)
    done(finished)
  }
  const slice = (steps: Steps) => {
    const until = renderMode.unlimited ? Infinity : performance.now() + SLICE
    try {
      do {
        if (!wanted()) return end(false)
        if (steps.next().done) return end(true)
      } while (performance.now() < until)
    } catch (error) {
      end(false)
      throw error
    }
    setTimeout(() => slice(steps), 0)
  }
  return {
    /** Whether a build is asked for and not yet done. */
    get pending() {
      return asked
    },
    ask() {
      if (asked) return
      asked = true
      before()
      waiting?.(true)
      afterPaint(() => slice(build()))
    },
  }
}
