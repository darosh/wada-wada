// Keeps the boxes in step with the graph: built when they come in view and the graph is not what
// they were built from, and not otherwise, since laying them out takes a moment.

import type { Hex } from './hex.ts'
import { laterBuild } from './later-build.ts'
import type { ViewState } from './hud-text.ts'
import type { TechScene } from './tech/scene.ts'
import { signature } from './view-math.ts'

export function techSync(
  tech: TechScene,
  of: {
    state: () => ViewState | undefined
    shown: () => boolean
    pins: () => ReadonlyMap<string, Hex>
    floorPins: () => ReadonlyMap<string, number>
    wake: () => void
    waiting?: (on: boolean) => void
  },
) {
  let built = ''
  const keyOf = (now: ViewState) =>
    JSON.stringify([signature(now), [...of.pins()], [...of.floorPins()]])
  const later = laterBuild({
    before() {
      tech.release()
      // nothing of it is shown until it is whole: boxes that come one by one are only noise
      tech.root.visible = false
      built = ''
    },
    *build() {
      const now = of.state()
      if (!now) return
      // what it is built from now: a change on the way is another build after this one
      const key = keyOf(now)
      yield* tech.buildSteps(now.graph, of.pins(), of.floorPins())
      built = key
    },
    wanted: of.shown,
    done(finished) {
      // what is half built is no use
      if (!finished) tech.release()
      tech.root.visible = finished
      const now = of.state()
      if (finished && now) tech.refresh(now)
      of.wake()
    },
    waiting: of.waiting,
  })
  return {
    /** Whether the boxes are yet to be laid out, so that there is nothing to frame. */
    get pending() {
      return later.pending
    },
    /** What was built is out of date, as after another theme or document. */
    forget() {
      built = ''
    },
    sync(now: ViewState) {
      if (!of.shown()) return
      if (keyOf(now) !== built) later.ask()
      if (!later.pending) tech.refresh(now)
    },
  }
}
