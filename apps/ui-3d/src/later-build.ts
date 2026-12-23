// A build that takes long is done after the picture shows the change that asked for it, and the
// one who asked is told that it goes on: a key that is pressed is answered at once, even if the
// answer is a blank view.

/** Takes the work to after the next picture. */
const afterPaint = (work: () => void) => requestAnimationFrame(() => setTimeout(work, 0))

/**
 * Runs `build` after a picture was drawn, once for however often it is asked meanwhile. `waiting`
 * is told when it starts and when it is over. `before` runs at once, to clear what is stale.
 */
export function laterBuild({
  before,
  build,
  done,
  waiting,
}: {
  before: () => void
  build: () => void
  done: () => void
  waiting?: (on: boolean) => void
}) {
  let asked = false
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
      afterPaint(() => {
        try {
          build()
        } finally {
          asked = false
          waiting?.(false)
          done()
        }
      })
    },
  }
}
