// The search for a better layout of the nodes in the 3D view, and what is shown while it runs.

import type { Edit, Graph } from '@wada-wada/graph'
import { layoutProblem, type View } from '@wada-wada/ui-3d'
import { optimizeLayout, type Optimization, type Running as Search } from './layout-ga/client.ts'
import type { Workspace } from './workspace.svelte.ts'

/** What of the 3D view the search needs: where the nodes are, and a layout to look at. */
export type SearchView = Pick<View, 'cells' | 'preview'>

export interface SearchContext {
  workspace: Workspace
  view: () => SearchView | undefined
  /** The graph as it is in the view. */
  graph: () => Graph
  /** The code and the graph agree, so a search makes sense. */
  linked: () => boolean
  apply: (edit: Edit) => boolean
}

/** How often the best is shown in the view, in milliseconds: every showing routes the links again. */
const SHOW_EVERY = 150

export class LayoutSearch {
  /** The state of the search, while there is one. Raw: it is replaced, and `overall` is compared by identity. */
  run = $state.raw<Optimization>()

  #search: Search | undefined
  /** The text that it was started on: another one is another graph. */
  #text = ''
  /** The cells at the start, to tell whether anything moved. */
  #cells = ''
  #shownAt = 0
  #timer: ReturnType<typeof setTimeout> | undefined
  readonly #c: SearchContext

  constructor(context: SearchContext) {
    this.#c = context
  }

  /** Whether a search is under way. */
  get running() {
    return !!this.#search
  }

  /** The text of the code is not the one that was searched. */
  get stale() {
    return !!this.#search && this.#c.workspace.code !== this.#text
  }

  /** The best layout in the view, not in the code: nothing runs again, and what plays goes on. */
  #showBest = () => {
    this.#timer = undefined
    this.#shownAt = performance.now()
    if (this.run) this.#c.view()?.preview(this.run.overall.cells)
  }

  start = () => {
    const view = this.#c.view()
    if (this.#search || !view || !this.#c.linked()) return
    // the selected nodes stay where they are
    const problem = layoutProblem(this.#c.graph(), view.cells(), this.#c.workspace.selected)
    this.#text = this.#c.workspace.code
    this.#cells = JSON.stringify(view.cells())
    this.#search = optimizeLayout(problem, (state) => {
      const better = state.overall !== this.run?.overall
      this.run = state
      if (!better) return
      const wait = SHOW_EVERY - (performance.now() - this.#shownAt)
      if (wait <= 0) this.#showBest()
      else this.#timer ??= setTimeout(this.#showBest, wait)
    })
  }

  #stop() {
    clearTimeout(this.#timer)
    this.#timer = undefined
    this.#search?.cancel()
    this.#search = undefined
  }

  /** Puts the nodes back where they were. */
  cancel = () => {
    this.#stop()
    this.run = undefined
    this.#c.view()?.preview()
  }

  /** Writes the best layout, which is in the view already, as one edit that can be undone. */
  keep = () => {
    const best = this.run?.overall
    // the panel stays, with what was found, until it is closed
    this.#stop()
    if (!best) return
    const view = this.#c.view()
    view?.preview(best.cells)
    const cells = view?.cells()
    // nothing moved: nothing to write, and the nodes are not pinned for it
    if (cells && JSON.stringify(cells) !== this.#cells) this.#c.apply({ type: 'place', cells })
  }

  close = () => {
    this.run = undefined
  }
}
