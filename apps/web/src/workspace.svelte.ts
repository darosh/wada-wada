// The document and the edits made to it: by the user in the views, or by an agent.
import { tick } from 'svelte'
import {
  isMetaEdit,
  paramEditing,
  readMeta,
  stripMeta,
  syntaxError,
  type CompositeType,
  type Edit,
  type EventType,
  type NodeCell,
  type NodeType,
} from '@wada-wada/graph'
import { applyEdit, isInMeta } from './apply.ts'
import {
  changedParams,
  changedProps,
  runsAgain,
  type ParamChange,
  type PropChange,
} from './live-params.ts'
import type { Recorder } from './scenario/recorder.ts'
import type { Session } from './session.svelte.ts'

/** Who made a change. */
export type ChangeSource = 'user' | 'agent'

/** What the workspace needs of the view that places the nodes: the 3D view. */
export interface WorkspaceView {
  cells(): Record<string, NodeCell>
  freeCell(type: string, floor?: number): NodeCell | undefined
  /** The floor that the camera is on now. */
  floor?(): number
  /** Whether the cell is free on every floor for the node, or for a new node of the type. */
  fits?(cell: NodeCell, who: { node: string } | { type: string }): boolean
}

/** How many changes are kept to be undone. */
const HISTORY = 100

export class Workspace {
  /** The text of the document. */
  code = $state.raw('')
  selected = $state.raw<string[]>([])
  /** Why the last edit was not made. */
  #refused = $state('')
  /** How many edits were not made, for the button to shake. */
  refusals = $state(0)
  get refused() {
    return this.#refused
  }
  set refused(why: string) {
    this.#refused = why
    if (why) this.refusals++
  }
  /** Where new nodes are to go once the graph has them. */
  placing = $state.raw<Record<string, NodeCell>>()
  /** Nodes deleted by an edit, kept off the view until the graph no longer has them. */
  deleted = $state.raw<ReadonlySet<string>>(new Set())
  /** The nodes made of others are shown without them. Only for the view: nothing keeps it. */
  folded = $state(false)
  /** Where the nodes were when they were folded, for those that no block places. */
  before = $state.raw<Record<string, NodeCell>>({})
  /** The text before each change, the last one last. */
  history = $state.raw<{ code: string; source: ChangeSource; added?: string }[]>([])
  view?: WorkspaceView
  /** Is told of the changes of the text, to record them. */
  journal?: Recorder
  /**
   * The pen: on, a parameter edit made in the graph is written into the code; off, it is put on
   * what plays only and the text is left as it is (EDITING.md, 10). Kept by the preferences.
   */
  pen = $state(true)
  /** The agent runs patches with no output: it measures and nobody hears. */
  silentAgent = $state(true)

  /** The text as the last change left it: typing since then is not to be undone with it. */
  #after: string | undefined
  /** What the last `add` made. */
  #added: string | undefined
  /** The type of what is to be placed, to find it another cell if its own is taken. */
  #placingType = ''
  /** Where the nodes are is kept as it is, while the links or the nodes change. */
  #pinning = false

  readonly session: Session

  constructor(session: Session, initial: string, pen = true) {
    this.session = session
    this.code = initial
    this.pen = pen
  }

  /** The text is not the one that the graph was made from. */
  get edited() {
    return this.session.source !== undefined && this.session.source !== this.code
  }

  /**
   * The text as typed in the editor. A change of the layout blocks alone, such as the text of a tip,
   * runs nothing again and is taken at once: no one has to apply it.
   */
  typed(next: string) {
    this.code = next
    const { source } = this.session
    if (source === undefined || source === next) return
    if (stripMeta(source) === stripMeta(next) && !readMeta(next).error) this.applyTyped()
  }

  /**
   * Brings what plays to the text as typed in the editor, which is not done as it is typed. Code
   * that does not parse is left alone: a run of it would only end what plays.
   */
  applyTyped() {
    if (!this.edited) return
    const why = syntaxError(this.code)
    this.refused = why ? `the code does not parse: ${why}` : ''
    if (why) return
    this.journal?.edit(undefined, this.session.source!, this.code)
    this.#follow(this.code)
  }

  toggleFold() {
    if (!this.folded) this.before = this.view?.cells() ?? {}
    this.folded = !this.folded
  }

  /** The text before a change, unless it is the placing that goes with another change. */
  #remember(source: ChangeSource, record = !this.#pinning, added?: string) {
    if (!record) return
    this.history = [...this.history, { code: this.code, source, added }].slice(-HISTORY)
  }

  /** The params that the last change of the whole text put in place on what plays. */
  applied: ParamChange[] = []

  /**
   * Brings what runs to a new text: a change of numbers is taken as it is, and put in place on what
   * plays where it is the number of a param, or another string of a property. Anything else runs
   * again.
   */
  #follow(next: string) {
    const { session } = this
    this.applied = []
    if (session.source === undefined) return
    const before = { code: session.source, graph: session.graph }
    let changes: ParamChange[] = []
    let props: PropChange[] = []
    const took = session.update(next, false, (graph) => {
      const after = { code: next, graph }
      changes = changedParams(before, after, (id) => Object.keys(session.live[id]?.params ?? {}))
      // while nothing plays, only running tells what the views are to show
      props = session.playing
        ? changedProps(before, after, (id) => Object.keys(session.live[id]?.settings ?? {}))
        : []
      return [...changes, ...props].map((c) => c.start)
    })
    if (took) {
      this.applied = changes
      for (const c of changes) void session.setParam(c.node, c.param, c.value)
      for (const c of props) void session.setProp(c.node, c.prop, c.value, true)
      return
    }
    this.#rerun(next)
  }

  /**
   * Brings what runs to a text that needs more than numbers: what the text got at its end is added
   * to what plays. Anything else runs the document again.
   */
  #rerun(next: string) {
    const { session } = this
    const adding = session.extend(next)
    if (typeof adding === 'string') {
      if (session.playing) {
        session.because(adding)
        void session.run(next, true, session.silent)
      } else void session.warmup(next, true)
      return
    }
    void adding.then((done) => {
      // another change may have come meanwhile: it has its own say
      if (done || this.code !== next) return
      session.because('the added statements could not run')
      void session.run(next, true, session.silent)
    })
  }

  #pin(edit: Edit, source: ChangeSource) {
    const view = this.view
    if (!['connect', 'disconnect', 'delete'].includes(edit.type) || !view) return true
    // the layout of the view follows the links, unless the cells are written down
    const cells = view.cells()
    if (edit.type === 'delete') delete cells[edit.node]
    if (!Object.keys(cells).length) return true
    this.#pinning = true
    const done = this.apply({ type: 'place', cells }, source)
    this.#pinning = false
    return done
  }

  /** Hides a deleted node until the graph is without it, and lets go of its mute. */
  #forget(node: string) {
    // a node made later with the same name is not to come muted
    this.session.unmix(node)
    this.deleted = new Set([...this.deleted, node])
  }

  /** Tells the journal of an edit: the placing that goes with another one is no step of its own. */
  #tell(edit: Edit, before: string, record: boolean | undefined) {
    if (!this.#pinning && record !== false) this.journal?.edit(edit, before, this.code, this.#added)
  }

  /** A slider of a variable was set: the text has the number, and what read it once may run again. */
  #followVariable(edit: Edit, next: string): boolean {
    const { session } = this
    const event = session.graph.nodes.find((n) => edit.type === 'setParam' && n.id === edit.node)
    const variable = event?.event?.kind === 'slider' ? event.event.variable : undefined
    if (variable === undefined) return false
    this.#follow(next)
    const names = (id: string) => Object.keys(session.live[id]?.params ?? {})
    // what ran once, or takes the value in a way that can't be set, is made anew
    if (session.playing && runsAgain({ code: next, graph: session.graph }, variable, names)) {
      session.because('the slider variable is read by code that runs once')
      void session.run(next, true, session.silent)
    }
    return true
  }

  /** Makes an edit of the graph on the text. False when it was not made, and `refused` says why. */
  apply(
    edit: Edit,
    source: ChangeSource = 'user',
    /** Whether undo goes back to the text before it. Not for the placing that goes with another edit. */
    record?: boolean,
  ): boolean {
    const { session } = this
    if (this.folded && edit.type === 'place') edit = { ...edit, collapsed: true }
    if (!this.#pinning && !this.#pin(edit, source)) return false
    this.refused = ''
    const stale = this.edited
    if ((stale || !session.ready) && !isMetaEdit(edit)) return false
    this.#added = undefined
    if (this.#staysInRuntime(edit, source)) return this.#keepInRuntime(edit)
    const applied = applyEdit(this.code, session.graph, edit)
    if (!applied.ok) {
      this.refused = applied.reason
      return false
    }
    const { next, ramped } = applied
    this.#added = applied.added
    // only what is deleted is hidden: a delete can be refused
    if (edit.type === 'delete') this.#forget(edit.node)
    // an edit that left the text as it was, such as a parameter of a module, is no step to undo
    const changed = next !== this.code
    if (changed) this.#remember(source, record, this.#added)
    const before = this.code
    this.code = next
    if (changed) this.#tell(edit, before, record)
    this.#after = next
    if (this.#added) this.selected = [this.#added]
    if (!stale && session.source !== undefined) this.#carry(edit, next, ramped)
    return true
  }

  /** Values are being written into the text whether or not the pen is on. */
  #saving = false

  /**
   * Writes the values that differ from the text into it, also with the pen off: those of the
   * selected nodes, or of all when none is selected. As one step to undo. Gives how many params of
   * how many nodes were written, or why nothing could be.
   */
  saveParams(): { params: number; nodes: number } | { reason: string } {
    const { session } = this
    if (this.edited || !session.ready) return { reason: 'run the code first' }
    const known = new Set(session.graph.nodes.map((n) => n.id))
    const chosen = this.selected.filter((id) => known.has(id))
    const ids = chosen.length ? chosen : [...known]
    const written = new Set<string>()
    let params = 0
    this.#saving = true
    try {
      for (const id of ids) {
        if (isInMeta(id)) continue
        for (const [param, now] of Object.entries(session.live[id]?.params ?? {})) {
          // the text and the graph are those after the last write
          const editing = paramEditing(this.code, session.graph, id, param)
          if (!editing.live || !(editing.main || editing.addable)) continue
          const was = editing.main ? editing.main.value : now.default
          if (Math.abs(was - now.value) <= 1e-6 * Math.max(1, Math.abs(now.value))) continue
          if (
            !this.apply(
              { type: 'setParam', node: id, param, value: now.value },
              'user',
              params === 0,
            )
          )
            continue
          params++
          written.add(id)
        }
      }
    } finally {
      this.#saving = false
    }
    return { params, nodes: written.size }
  }

  /** A value the user sets with editing off, which goes to what plays and not into the text. */
  #staysInRuntime(edit: Edit, source: ChangeSource): edit is Extract<Edit, { type: 'setParam' }> {
    return (
      !this.pen &&
      !this.#saving &&
      source === 'user' &&
      edit.type === 'setParam' &&
      !isInMeta(edit.node)
    )
  }

  /** The pen is off: the value goes to what plays and not into the text. False, with a reason, when it can't. */
  #keepInRuntime(edit: Extract<Edit, { type: 'setParam' }>): boolean {
    const { session } = this
    // the text is not touched, so what the code says about it does not matter: what plays has it or not
    const plays = edit.param in (session.live[edit.node]?.params ?? {})
    if (!plays && !paramEditing(this.code, session.graph, edit.node, edit.param).live) {
      this.refused = 'editing is off, and nothing that plays has this value to change'
      return false
    }
    void session.setParam(edit.node, edit.param, edit.value)
    return true
  }

  /** What the edit did to the text is brought to what plays: set in place, or run anew. */
  #carry(edit: Edit, next: string, ramped: boolean | undefined) {
    const { session } = this
    if (this.#followVariable(edit, next)) return
    // a property with another value, such as a waveform: the text says what to put in place
    if (edit.type === 'setProp') return this.#follow(next)
    if (session.update(next, ramped)) {
      if (edit.type === 'setParam' && ramped)
        void session.setParam(edit.node, edit.param, edit.value)
      return
    }
    // lines came or went: only running tells what the graph is now
    if (edit.type === 'delete' || edit.type === 'disconnect') this.selected = []
    this.#rerun(next)
  }

  /**
   * Adds a node, in the cell last clicked or the first free one to its right, on the floor of the
   * camera. `where` says a cell, or only a floor. Gives its id.
   */
  addNode(
    type: NodeType | EventType | CompositeType,
    source: ChangeSource = 'user',
    where: { cell?: NodeCell; floor?: number } = {},
  ) {
    const cell = where.cell ?? this.view?.freeCell(type, where.floor)
    if (!this.apply({ type: 'add', nodeType: type }, source)) return undefined
    const added = this.#added
    if (added && cell) {
      this.placing = { [added]: cell }
      this.#placingType = type
    }
    return added
  }

  /** Puts the nodes of `placing` in their cells once the graph has them. Called when it changes. */
  place() {
    const wanted = this.placing
    if (
      !wanted ||
      !Object.keys(wanted).every((id) => this.session.graph.nodes.some((n) => n.id === id))
    )
      return
    this.placing = undefined
    // the view has the nodes once it has drawn the graph
    void tick().then(() => {
      const cells = this.view?.cells() ?? {}
      const places = { ...wanted }
      // the graph came after the cell was chosen: the members of a composite may be laid out on it
      for (const [id, [q, r, floor]] of Object.entries(wanted)) {
        // seen from above, nodes do not overlap: the floor does not make a cell free
        const taken = Object.entries(cells).some(
          ([other, c]) => other !== id && c[0] === q && c[1] === r,
        )
        const elsewhere = taken ? this.view?.freeCell(this.#placingType, floor) : undefined
        if (elsewhere) places[id] = elsewhere
      }
      this.apply({ type: 'place', cells: { ...cells, ...places } }, 'user', false)
    })
  }

  /** Replaces the whole text. Refused, with the parser's message, when it does not parse. */
  setSource(
    next: string,
    source: ChangeSource = 'user',
  ): { ok: true } | { ok: false; reason: string } {
    const reason = syntaxError(next)
    if (reason) return { ok: false, reason }
    this.#remember(source)
    const before = this.code
    this.code = next
    this.#after = next
    this.journal?.edit(undefined, before, next)
    this.#follow(next)
    return { ok: true }
  }

  /**
   * Goes back to the text before the last change. False when there is none, or when the text has
   * been typed over since: that is not undone with it.
   */
  undo() {
    const last = this.history.at(-1)
    if (!last || this.code !== this.#after) return false
    this.history = this.history.slice(0, -1)
    this.journal?.undo(this.code, last.code)
    this.code = last.code
    this.#after = last.code
    this.selected = []
    // what was deleted may be back, even before the graph ever was without it. What the undone step
    // added stays until the run is without it: its cell is gone from the text, and shown meanwhile
    // it would flash on a cell of the layout
    this.deleted = new Set(last.added ? [last.added] : [])
    this.#follow(last.code)
    return true
  }
}
