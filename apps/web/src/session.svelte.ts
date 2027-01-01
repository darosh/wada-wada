// One running document: the sandbox, its graph and what changes while it plays.
import { appColors } from './colors.ts'
import {
  emptyGraph,
  mixGroups,
  isModule,
  stripMeta,
  nodesOf,
  withSkeleton,
  type Graph,
  type GraphNode,
  type Instrument,
  type NodeLive,
  type Primitive,
  type ScopeData,
} from '@wada-wada/graph'
import {
  allows,
  createSandbox,
  lineFor,
  parsePolicy,
  unknownRequests,
  type ClipLive,
  type TransportLive,
  type ClipNote,
  type HostRequest,
  type GuiPart,
  type MidiMessage,
  type Note,
  type PolicyLine,
  type RecordAction,
  type Progress,
  type Sandbox,
  type SandboxOptions,
  type ScopeTarget,
  type OfflineEvent,
  type TakeEvent,
  NO_GUI,
} from '@wada-wada/sandbox'

import { inputsByCall } from './input-calls.ts'
import { recallListening, rememberListening } from './preferences.ts'
import { addLine, currentPolicy } from './policy-store.ts'

const INTERVAL = 70 // ms between live updates
/** How often a run is started again because it was refused hosts, before it is left with the errors. */
const HOST_RESTARTS = 5

export type HostDecision = 'session' | 'always' | 'deny'

/**
 * Experiment: a document that asks for an audio input needs the origin of the page, like a device,
 * and so does its warm-up, which runs it as well. By its text, which a spelled-out name escapes.
 */
const asksForInput = (source: string) => /\bgetUserMedia\b/.test(source)

const hostKey = (r: HostRequest) => `${r.role === 'media' ? 'media ' : ''}${lineFor(r.url)}`

/**
 * The clips of the runtime with the sequences of the graph that they are. A clip is known
 * by its name, and of several with one name the n-th goes to the n-th.
 */
function clipsOf(graph: Graph, clips: readonly ClipLive[]) {
  const found: [ClipLive, string][] = []
  const taken = new Map<string, number>()
  for (const { id, event } of graph.nodes) {
    if (event?.kind !== 'clip') continue
    const n = taken.get(event.name) ?? 0
    taken.set(event.name, n + 1)
    const clip = clips.filter((c) => c.name === event.name)[n]
    if (clip) found.push([clip, id])
  }
  return found
}

/** Puts the state of the clips of the runtime on the sequences of the graph. */
function withClips(nodes: Record<string, NodeLive>, graph: Graph, clips: readonly ClipLive[]) {
  const result = { ...nodes }
  for (const [clip, id] of clipsOf(graph, clips)) {
    result[id] = {
      created: 0,
      started: 0,
      ended: 0,
      params: {},
      settings: {},
      clip: { id: clip.id, state: clip.state, cycle: clip.cycle },
    }
  }
  return result
}

/**
 * The transports of the runtime with those of the graph: the n-th that the code made is the n-th that the graph has, which is the
 * order of the text.
 */
function withTransports(
  nodes: Record<string, NodeLive>,
  graph: Graph,
  transports: readonly TransportLive[],
) {
  const result = { ...nodes }
  let n = 0
  for (const { id, event } of graph.nodes) {
    if (event?.kind !== 'transport') continue
    const found = transports[n++]
    if (found)
      result[id] = { created: 0, started: 0, ended: 0, params: {}, settings: {}, transport: found }
  }
  return result
}

/** A note of a sequence of the graph, a moment before it plays. Times are those of `ClipNote`. */
export interface SentNote {
  node: string
  note: number
  at: number
  length: number
  instrument?: string
}

/** What a warm-up found, which a run of the same document fills. */
interface Skeleton {
  /** Disposed, but it can still follow edits of the document. */
  sandbox: Sandbox
  source: string
  graph: Graph
  /** Its sites are no longer numbered as a run of the text numbers them. */
  renamed?: boolean
}

export class Session {
  graph = $state.raw<Graph>(emptyGraph())
  live = $state.raw<Record<string, NodeLive>>({})
  /** The node whose GUI has a window, how big the GUI is once the frame has made it, and why not. */
  guiNode = $state<string | undefined>()
  guiSize = $state.raw<{ width: number; height: number } | undefined>()
  guiWhy = $state<string | undefined>()
  /** The module of the window has no GUI: the window is only the bar of its state. */
  guiNone = $state(false)
  /** The parts of the GUI that are shown or hidden (the parameters, the editor), when it has more than one. */
  guiParts = $state.raw<GuiPart[] | undefined>()
  /** One of the parts is shown at a time. */
  guiExclusive = $state(false)
  /** What is shown of the parts of the GUIs, by id: the same for every module, and kept when the window is closed. */
  guiView = $state.raw<Record<string, boolean>>({})
  /** The window shows what the module says of itself, under its GUI: for every module. */
  guiInfo = $state(false)
  /** Counts the clicks on a module: the window of one that is open comes to the front. */
  guiTouched = $state(0)
  scopes = $state.raw<Record<string, ScopeData>>({})
  /** What each tagged `console.info` of the code said last, by id. */
  says = $state.raw<Record<string, string>>({})
  errors = $state.raw<string[]>([])
  playing = $state(false)
  /** Hosts outside the security policy that a run is held for, until `answer`. */
  asking = $state.raw<HostRequest[]>()
  /** A document that asks for an audio input waits to be allowed the origin of the page, until `answerInput`. */
  askingInput = $state(false)
  /** Settings > Security policy is open. */
  policyOpen = $state(false)
  #answered?: (decision: HostDecision | undefined) => void
  #inputAnswered?: (allowed: boolean | undefined) => void
  /** What the user said of the origin of the page for audio inputs, for this session: nothing yet, or yes or no. */
  #inputAllowed?: boolean = recallListening() || undefined
  /** Allowed for this session, until the page is loaded again: not part of the policy. */
  #allowed: PolicyLine[] = []
  /** Refused by the user, for the rest of this session. */
  #denied = new Set<string>()
  #hostRestarts = 0
  /** The run may ask the user. */
  #asks = true

  /** How many times a document was run on this session: a live edit is not one, a restart is. */
  restarts = 0
  /** The document the graph belongs to. */
  source = $state.raw<string>()
  /** The graph is of `source`, not of what was there before it. */
  ready = $state(false)
  /**
   * A run is under way over a graph that was ready: it is still the one on screen, so it looks as
   * it did, though nothing can be edited until the run is ready.
   */
  settling = $state(false)
  /** How far a warm-up is. The graph is only shown when it is done. */
  loading = $state.raw<Progress>()
  /** Is told of what the user or an agent starts, stops and mixes, to record it. */
  journal?: { transport(step: { action: string; [field: string]: unknown }): void }

  /** The run that plays is a silent one: measured, and not sent to the output. */
  silent = $state(false)
  /** The browser has not let audio start: it needs a tap or a click of the user. */
  blocked = $state(false)
  /** What to measure besides what `wanted` asks for, for the agent. */
  watched = $state.raw<ScopeTarget[]>([])
  /** Some of what is in `source` is only heard after the next run. */
  pending = $state(false)
  /** How many edits of the code were put in place on what plays, for the button to spin: not those of the layout, nor of a silent run. */
  updates = $state(0)
  /** How many runs started over what played, for the play button to show it. */
  restarted = $state(0)

  /** Functions of the document that play notes. */
  instruments = $state.raw<Instrument[]>([])

  /** Patterns of the code that can be started and stopped. */
  clips = $state.raw<ClipLive[]>([])

  /** Told the notes that sequences are about to play, by the node of the sequence. Set by the app. */
  onNotes?: (notes: SentNote[]) => void

  /** Told what plugins send as MIDI, a moment before it is heard, by the id of the plugin's node. Set by the app. */
  onMidi?: (messages: MidiMessage[]) => void

  /** Nodes that are muted, and soloed, by id. They stay over runs and edits. */
  muted = $state.raw<ReadonlySet<string>>(new Set())
  soloed = $state.raw<ReadonlySet<string>>(new Set())
  /** Nodes that let sound pass from their input to their output, by id. */
  bypassed = $state.raw<ReadonlySet<string>>(new Set())
  /**
   * Every node seen in runs of one text, by id: one that is only made while notes play is
   * muted in a new run before it is there again. Of another text the keys may be of others.
   */
  #seen = { source: '', nodes: new Map<string, GraphNode>() }

  /** Recorders of the code make takes. Set by the app: a run has it as it is, and a change goes to the one that plays. */
  #recorders = true
  get recorders() {
    return this.#recorders
  }
  set recorders(on: boolean) {
    this.#recorders = on
    this.#sandbox?.setRecorders(on).catch(() => {})
  }
  /** What a take of a recorder of the code that ends is given to. Set by the app. */
  onTake?: (take: TakeEvent) => void
  /**
   * The next run renders the code offline (`Run > Offline recording`): faster than real time, in silence, the takes of its recorders
   * saved as always. Set by the app; a run has it as it is when it begins.
   */
  offline = false
  /**
   * The next run is a render of a video, stepped by the page: offline, in silence, with no takes of the code, and with no loop that
   * asks what the patch does by the clock. The page asks for each frame: `advance` and `poll`.
   */
  render = false
  #pollOnce: (() => Promise<boolean>) | undefined
  /** How far a render is, in seconds of the render, and where the takes that were asked for end. None when nothing renders. */
  rendering = $state<{ seconds: number; end?: number } | undefined>()
  /** Renders a stepped run (`render`) up to that time, in seconds: where it is, at or one quantum after. */
  advance(seconds: number) {
    if (!this.#sandbox) throw new Error('nothing runs')
    return this.#sandbox.advance(seconds)
  }

  /** Reads what the patch does, for a render, once: `live` is what it was at the time that the render is at. */
  async poll() {
    await this.#pollOnce?.()
  }

  /** A render that ends, with its seconds. Set by the app. */
  onRendered?: (seconds: number) => void
  /** What to look at with a scope. Set by the app. */
  wanted: () => ScopeTarget[] = () => []
  #sandbox?: Sandbox
  /** The one that made the graph, which stays after a stop. */
  #last?: Sandbox
  /** A warm-up under way. Never in `#sandbox`, so nothing plays on it. */
  #warming?: Sandbox
  #skeleton?: Skeleton
  /** The skeleton that the graph of `#last` is merged over. */
  #over?: Skeleton

  /** The graph of the run, before the skeleton is put under it. */
  #raw: Graph = emptyGraph()

  #merged(graph: Graph) {
    this.#raw = graph
    return this.#over ? withSkeleton(graph, this.#over.graph) : graph
  }

  /**
   * A run of a text that was not warmed up, as one after an edit, shows no node that only
   * a note makes until a key is pressed. A silent warm-up of the text beside the run finds
   * them, and they are put under the graph of the run when it is done.
   */
  async #warmBeside(source: string, running: Sandbox) {
    let warming: Sandbox | undefined
    try {
      warming = this.#warming = createSandbox(source, {
        warmup: true,
        input: this.#inputFor(source),
        inputs: this.#inputsOfGraph(),
        ...this.#hosts(),
      })
      const { graph } = await warming.warm()
      if (this.#warming !== warming || this.#sandbox !== running) return
      this.#skeleton = this.#over = { sandbox: warming, source, graph }
      this.graph = this.#merged(this.#raw)
    } catch {
      // the run has its own errors, and shows what it has
    }
    if (this.#warming === warming) this.#warming = undefined
    warming?.dispose()
  }

  #passNotes(notes: readonly ClipNote[], clips: readonly ClipLive[]) {
    if (!notes.length || !this.onNotes) return
    const nodes = new Map(clipsOf(this.graph, clips).map(([clip, id]) => [clip.id, id]))
    const found = notes.flatMap(({ clip, ...rest }) => {
      const node = nodes.get(clip)
      return node ? [{ node, ...rest }] : []
    })
    if (found.length) this.onNotes(found)
  }

  /** Notes the nodes that a run of this text has. */
  #learn(source: string) {
    if (this.#seen.source !== source) this.#seen = { source, nodes: new Map() }
    for (const node of this.graph.nodes) this.#seen.nodes.set(node.id, node)
  }

  /** What is muted and soloed, by node key, as the sandbox takes it for this text. */
  #mix(source = this.source) {
    const seen = this.#seen.source === source ? this.#seen.nodes.values() : []
    const nodes = nodesOf(this.graph, seen)
    return mixGroups({ nodes, edges: [] }, this.muted, this.soloed, (n) => n.key, this.bypassed)
  }

  #sendMix() {
    // nothing to do when it was stopped meanwhile
    this.#sandbox?.setMix(this.#mix()).catch(() => {})
  }

  setMix(
    muted: ReadonlySet<string>,
    soloed: ReadonlySet<string>,
    bypassed: ReadonlySet<string> = this.bypassed,
  ) {
    this.#tellMix('mute', this.muted, muted)
    this.#tellMix('solo', this.soloed, soloed)
    this.#tellMix('bypass', this.bypassed, bypassed)
    this.#mixAs(muted, soloed, bypassed)
  }

  #tellMix(action: string, was: ReadonlySet<string>, now: ReadonlySet<string>) {
    for (const node of new Set([...was, ...now]))
      if (was.has(node) !== now.has(node))
        this.journal?.transport({ action, node, on: now.has(node) })
  }

  /** A mix that nobody chose, as when a node is gone: it is not recorded. */
  #mixAs(muted: ReadonlySet<string>, soloed: ReadonlySet<string>, bypassed: ReadonlySet<string>) {
    this.muted = muted
    this.soloed = soloed
    this.bypassed = bypassed
    this.#sendMix()
  }

  /** Forgets that a node was muted, soloed or bypassed. */
  unmix(id: string) {
    const without = (set: ReadonlySet<string>) => new Set([...set].filter((one) => one !== id))
    this.#mixAs(without(this.muted), without(this.soloed), without(this.bypassed))
  }

  /** For another document: nothing is muted, and its ids are its own. */
  forgetMix() {
    this.#seen = { source: '', nodes: new Map() }
    this.#mixAs(new Set(), new Set(), new Set())
  }

  stop() {
    if (this.playing) this.journal?.transport({ action: 'stop' })
    this.#halt()
  }

  /** Ends everything, without a journal entry: for a session that is replaced, as by hot reload. */
  dispose() {
    this.#halt()
  }

  /** False if the run was ended while it waited for the hosts that its text asks of. */
  async #permit(source: string, ask: boolean) {
    this.#asks = ask
    const unknown = ask ? this.#unknown(source) : []
    if (unknown.length && (await this.#ask(unknown)) === undefined) return false
    if (ask && asksForInput(source) && this.#inputAllowed === undefined && !this.#sharesOrigin()) {
      const answer = await this.#askInput()
      if (answer === undefined) return false
      this.#inputAllowed = answer
    }
    return true
  }

  /** A device of the output was chosen and allowed already: the sandbox has the origin of the page. */
  #sharesOrigin() {
    return Object.values(this.outputDevices).some(Boolean)
  }

  /** Whether the code gets the audio inputs: it asks for one, and the user allows what it costs. */
  #inputFor(source: string) {
    return asksForInput(source) && (this.#inputAllowed ?? this.#sharesOrigin())
  }

  #askInput() {
    this.askingInput = true
    return new Promise<boolean | undefined>((resolve) => (this.#inputAnswered = resolve))
  }

  /** Settings > Security policy: whether documents that ask for an audio input are let in without asking. Kept. */
  allowListening(on: boolean) {
    rememberListening(on)
    this.#inputAllowed = on ? true : undefined
  }

  /** The answer to `askingInput`: allowed, the code runs with its inputs, or not, and runs without. `always` keeps it. */
  answerInput(allowed?: boolean, always = false) {
    if (allowed && always) rememberListening()
    const done = this.#inputAnswered
    this.#inputAnswered = undefined
    this.askingInput = false
    done?.(allowed)
  }

  /** The errors of a run, and for a run that cannot ask, the line that would let a refused host in. */
  #errorsOf({
    errors,
    refused,
  }: {
    errors: string[]
    refused: { url: string; directive: string }[]
  }) {
    if (this.#asks) return [...errors]
    const hints = this.#refused(refused).map(
      (r) => `add "${hostKey(r)}" in Settings > Security policy to allow ${r.url}`,
    )
    return [...errors, ...hints]
  }

  /** What changes while it plays, as the app shows it. */
  #show(live: Awaited<ReturnType<Sandbox['live']>>) {
    for (const [id, { input }] of Object.entries(live.nodes))
      if (input?.call !== undefined) this.#inputCalls[id] = input.call
    this.blocked = live.blocked
    this.#showGui(live.gui)
    this.live = withTransports(
      withClips(live.nodes, this.graph, live.clips),
      this.graph,
      live.transports,
    )
    this.#passNotes(live.notes, live.clips)
    if (live.midi.length) this.onMidi?.(live.midi)
    if (JSON.stringify(live.clips) !== JSON.stringify(this.clips)) this.clips = live.clips
    this.scopes = live.scopes
    if (JSON.stringify(live.says) !== JSON.stringify(this.says)) this.says = live.says
    const errors = this.#errorsOf(live)
    if (errors.length !== this.errors.length) this.errors = errors
  }

  /** What the sandbox says of the window that is open: its size, its parts, and what is shown of them. */
  #showGui(gui: Awaited<ReturnType<Sandbox['live']>>['gui']) {
    const size = gui && { width: gui.width, height: gui.height }
    if (size?.width !== this.guiSize?.width || size?.height !== this.guiSize?.height)
      this.guiSize = this.guiNode === undefined ? undefined : size
    const parts = this.guiNode === undefined ? undefined : gui?.parts
    if (JSON.stringify(parts) !== JSON.stringify(this.guiParts)) this.guiParts = parts
    this.guiExclusive = !!gui?.exclusive
    if (gui?.view && JSON.stringify(gui.view) !== JSON.stringify(this.guiView))
      this.guiView = gui.view
  }

  /** The graph of a warm-up of this very text, if there is one that a run may build on. */
  #skeletonOf(source: string) {
    const skeleton = this.#skeleton
    return skeleton?.source === source && !skeleton.renamed ? skeleton : undefined
  }

  /** A run that somebody asked for, not one that follows an edit. */
  #newRun() {
    this.journal?.transport({ action: 'run' })
    this.#forgetHosts()
  }

  /** What a new run starts without: the restarts that the one before used. */
  #forgetHosts() {
    this.#hostRestarts = 0
  }

  /** Asks about hosts, and waits. `undefined` if the run was ended meanwhile. */
  #ask(requests: HostRequest[]) {
    this.#cancelAsk()
    this.asking = requests
    return new Promise<HostDecision | undefined>((resolve) => (this.#answered = resolve))
  }

  #cancelAsk() {
    // a question about an input that is open when a new run begins is no answer
    this.answerInput()
    const done = this.#answered
    this.#answered = undefined
    this.asking = undefined
    done?.(undefined)
  }

  /**
   * The answer to what `asking` holds. `lines` are the policy lines for the hosts, as the user
   * edited them: kept for good (`always`), or until the page is loaded again (`session`). `deny` runs without them.
   */
  answer(decision: HostDecision, lines: string[]) {
    const requests = this.asking
    if (!requests) return
    if (decision === 'deny') for (const r of requests) this.#denied.add(hostKey(r))
    else {
      const { lines: parsed } = parsePolicy(lines.join('\n'))
      if (decision === 'always') for (const l of parsed) addLine(l.media ? `media ${l.url}` : l.url)
      else this.#allowed.push(...parsed)
    }
    const done = this.#answered
    this.#answered = undefined
    this.asking = undefined
    done?.(decision)
  }

  #hosts() {
    // a run that loads plugins or samples from the net takes a while to end
    return { policy: currentPolicy(), once: this.#allowed, vars: appColors(), runTimeout: 60_000 }
  }

  /** What a script asks of hosts that nothing allows or refused yet. */
  #unknown(source: string) {
    return unknownRequests(source, currentPolicy(), this.#allowed).filter(
      (r) => !this.#denied.has(hostKey(r)),
    )
  }

  /** Requests that the frame refused, which nothing allows or refused yet. */
  #refused(refused: readonly { url: string; directive: string }[]) {
    const all = [...currentPolicy(), ...this.#allowed]
    const seen = new Set<string>()
    return refused
      .filter(({ url }) => /^https?:/.test(url))
      .map(({ url, directive }): HostRequest => ({
        url,
        role: directive.startsWith('script')
          ? 'script'
          : directive.startsWith('media')
            ? 'media'
            : 'connect',
        start: 0,
        end: 0,
      }))
      .filter((r) => !allows(all, r.url, r.role) && !this.#denied.has(hostKey(r)))
      .filter((r) => !seen.has(hostKey(r)) && seen.add(hostKey(r)))
  }

  /**
   * The frame refused hosts that the scan did not see: asks, and runs again with the answer.
   * True if it did, and the caller is done. `again` runs it once more, with the hosts that were let in.
   */
  async #restartForHosts(
    refused: readonly { url: string; directive: string }[],
    again: () => void,
  ) {
    const more = this.#refused(refused)
    if (!this.#asks || !more.length || this.#hostRestarts >= HOST_RESTARTS) return false
    this.#hostRestarts++
    const decision = await this.#ask(more)
    // a denied host is not asked again, and the run goes on as it is
    if (decision === undefined) return true
    if (decision === 'deny') return false
    again()
    return true
  }

  /** Ends what plays and what warms up, as before another run. */
  /** How a render goes: it is shown while it runs, and ends the run when it is over or cannot be made. */
  #rendered(sandbox: Sandbox, { phase, seconds, end, reasons }: OfflineEvent) {
    if (this.#sandbox !== sandbox) return
    if (phase === 'rendering') {
      this.rendering = { seconds, end }
      return
    }
    if (phase === 'refused')
      this.errors = [...this.errors, ...(reasons ?? []).map((r) => `offline: ${r}`)]
    this.#halt()
    if (phase === 'done') this.onRendered?.(seconds)
  }

  #halt() {
    this.rendering = undefined
    this.#pollOnce = undefined
    this.#cancelAsk()
    this.#warming?.dispose()
    this.#warming = undefined
    this.loading = undefined
    this.#sandbox?.dispose()
    this.#sandbox = undefined
    this.settling = false
    this.guiNode = this.guiSize = this.guiWhy = this.guiParts = undefined
    this.guiNone = false
    this.playing = false
    this.blocked = false
    this.scopes = {}
    // no take is on in what is gone: they were ended and saved with it
    this.live = Object.fromEntries(
      Object.entries(this.live).map(([id, node]) => [
        id,
        node.recorder ? { ...node, recorder: { open: [] } } : node,
      ]),
    )
  }

  /**
   * Takes over an edit that needs no new run. `ramped` when what is playing
   * already got the new value.
   */
  update(source: string, ramped = false, applied?: (graph: Graph) => Iterable<number>) {
    const sandbox = this.#last
    let covered: number[] = []
    const updated = sandbox?.update(source, applied && ((graph) => (covered = [...applied(graph)])))
    if (!updated) return false
    const skeleton = this.#skeleton
    if (skeleton) {
      const next =
        skeleton.sandbox === sandbox ? updated : skeleton.sandbox.update(source, () => covered)
      if (next) Object.assign(skeleton, { source, graph: next.graph })
    }
    this.graph = this.#merged(updated.graph)
    if (this.#seen.source === this.source) this.#seen.source = source
    // the block of the layout runs nothing: there is nothing to tell of it
    if (!this.silent && this.source !== undefined && stripMeta(this.source) !== stripMeta(source))
      this.updates++
    this.source = source
    void updated.heard.then((heard) => {
      if (!heard && !ramped && this.#last === sandbox && this.playing) this.pending = true
    })
    return true
  }

  /**
   * Adds the statements that the text got at its end to what plays, without running it again.
   * A string at once when the change is more than that, saying why, or nothing plays: then nothing
   * was done. Else, as for a run, the text is the one that plays and the session is not ready
   * until the graph has the new nodes; the promise says whether that worked, and if not, a run
   * is to follow.
   */
  extend(source: string): Promise<boolean> | string {
    const sandbox = this.#last
    if (!sandbox || !this.playing) return 'nothing plays'
    const adding = sandbox.extend(source)
    if (typeof adding === 'string') return adding
    const known = new Set(this.instruments.map((i) => i.name))
    const found = [...sandbox.instruments]
    // what a new one makes shows only once it has played, silently, beside the run
    this.#unwarmed ||= found.some((i) => !known.has(i.name))
    // one under way is of the text as it was: it would bring back what is gone
    if (this.#warming) {
      this.#warming.dispose()
      this.#warming = undefined
      this.#unwarmed = true
    }
    // what the warm-up found has no new nodes to show, which the run has: only its links move
    const skeleton = this.#skeleton
    if (skeleton) {
      const graph = skeleton.sandbox.relink(source)
      // it names things as they were: a later run of this text does not
      if (graph) Object.assign(skeleton, { source, graph, renamed: true })
      else this.#skeleton = this.#over = undefined
    }
    if (this.#seen.source === this.source) this.#seen.source = source
    this.source = source
    this.ready = false
    const mine = ++this.#extensions
    return adding.then(
      (updated) => {
        if (this.#last !== sandbox) return false
        this.graph = this.#merged(updated.graph)
        this.instruments = found
        // not while a later one is under way
        if (mine === this.#extensions) {
          this.ready = true
          if (this.#unwarmed && found.length) void this.#warmBeside(this.source!, sandbox)
          this.#unwarmed = false
        }
        return true
      },
      () => false,
    )
  }

  /** A run that starts over what plays is told to the button, as made by an edit or by the user; a silent one nobody hears. */
  #signalRestart(silent: boolean) {
    if (this.playing && !silent) this.restarted++
  }

  /** Why the next run is made: of an edit that could not be put in place on what plays. */
  because(reason: string) {
    this.#why = reason
  }
  #why = ''

  /** A warm-up beside the run is still to be made. */
  #unwarmed = false

  /** How many times `extend` has begun. */
  #extensions = 0

  /** Why the last run was made, when an edit made it, and not a click on Run. */
  restartReason = ''

  /**
   * Plays an instrument. Resolves to a voice to hand to `release` for a note that
   * lasts until it is let go, and to nothing for a one-shot.
   */
  async play(name: string, note?: Note) {
    return this.#sandbox?.play(name, note).catch((error) => {
      this.errors = [...this.errors, String(error)]
      return undefined
    })
  }

  /** Plays or stops a transport of the code, or sets its tempo. The code is not changed. */
  transport(id: number, action: 'play' | 'stop' | 'tempo', value?: number) {
    this.#sandbox?.transport(id, action, value).catch(() => {})
  }

  /** A take of a recorder of the code: starts one, or ends the ones that are on. Says why not. */
  async recorderTake(node: string, action: 'start' | 'stop') {
    // no text is the answer of a take that went well
    if (!this.#sandbox) return 'run the code to record'
    return await this.#sandbox.recorderTake(node, action).catch((error: Error) => error.message)
  }

  /** The take of a stream out, as PCM: starts, hands over what it heard, stops. */
  streamRecord(node: string, action: RecordAction) {
    return this.#sandbox?.streamRecord(node, action).catch(() => undefined)
  }

  /**
   * Plays or pauses the element of a media node (`state`: `playing` or `paused`), or sets its `position` in seconds,
   * `playbackRate` or `loop`. The code is not changed.
   */
  media(node: string, name: string, value?: Primitive) {
    this.#sandbox?.media(node, name, value).catch(() => {})
  }

  /** Starts or stops a clip on the next cycle of its clock. */
  clip(id: number, action: 'start' | 'stop') {
    const node = clipsOf(this.graph, this.clips).find(([clip]) => clip.id === id)?.[1]
    if (node) this.journal?.transport({ action: 'clip', node, state: action })
    this.#sandbox?.clip(id, action).catch(() => {})
  }

  release(voice: number) {
    this.#sandbox?.release(voice).catch(() => {})
  }

  /** MIDI to a plugin of the code that takes it, by the id of its node. */
  sendMidi(node: string, bytes: number[]) {
    this.#sandbox?.sendMidi(node, bytes).catch(() => {})
  }

  /** Tries another value for a number of the code, without changing it. */
  preview(start: number, value: number) {
    this.#sandbox?.preview(start, value).catch(() => {})
  }

  /** Gives a slider variable of what plays another value. */
  setVariable(name: string, value: number) {
    this.#sandbox?.setVariable(name, value).catch(() => {})
  }

  /** The GUI of a node has a window, if the node is a module. */
  openGuiOf(node: string) {
    // nothing plays, nothing has a state or a GUI: a window of nothing is no use
    if (this.#sandbox && isModule(this.graph.nodes.find((n) => n.id === node)))
      void this.#openGui(node)
  }

  async #openGui(node: string) {
    // the window stays as it is, with the GUI that it has, until the one of this node is made: it replaces it
    this.guiTouched++
    this.guiNode = node
    this.guiWhy = undefined
    this.guiNone = false
    // the parts that were shown for the last are shown for this
    await this.#sandbox?.guiView(this.guiView).catch(() => {})
    const why = await this.#sandbox?.gui(node, true).catch((error: Error) => error.message)
    if (this.guiNode !== node) return
    // no GUI, only the bar; a failure of one that there is gets to be read
    if (why === NO_GUI) this.guiNone = true
    else if (why) this.guiWhy = why
  }

  /** Shows or hides a part of the GUI. */
  setGuiPart(part: string, on: boolean) {
    this.#sandbox?.guiPart(part, on).catch(() => {})
  }

  /** What a module says of itself, as the lines of a table. */
  infoOf(node: string): Promise<[string, string][]> {
    return this.#sandbox?.info(node).catch(() => []) ?? Promise.resolve([])
  }

  closeGui() {
    const node = this.guiNode
    this.guiNode = this.guiSize = this.guiWhy = this.guiParts = undefined
    this.guiExclusive = false
    this.guiNone = false
    this.#sandbox?.place(undefined)
    if (node) void this.#sandbox?.gui(node, false).catch(() => {})
  }

  /** The state of a module as it is now: nothing when it has none, or nothing plays. */
  stateOf(node: string): Promise<unknown> {
    return this.#sandbox?.state(node).catch(() => undefined) ?? Promise.resolve(undefined)
  }

  /** The frame lies over this place, for the GUI that is open. */
  placeGui(
    place: { x: number; y: number; width: number; height: number; layer?: number } | undefined,
  ) {
    this.#sandbox?.place(place)
  }

  /** Resolves when what plays has the value. */
  setParam(node: string, param: string, value: number) {
    // nothing to do when it was stopped meanwhile
    return this.#sandbox?.setParam(node, param, value).catch(() => {}) ?? Promise.resolve()
  }

  /** The output device that the user chose for each destination, by its node id. */
  outputDevices: Record<string, string> = {}

  /** The place of the context of a destination in the order they are made in, which its key says. */
  #contextOf(node: string) {
    const key = this.graph.nodes.find((n) => n.id === node)?.key
    return key?.startsWith('destination:') ? Number(key.slice('destination:'.length)) : undefined
  }

  /** The devices of the contexts that the code makes, by the order of them: of the graph on screen. */
  #sinksOfGraph(): string[] | undefined {
    const sinks: string[] = []
    for (const { id, key } of this.graph.nodes) {
      if (!key.startsWith('destination:')) continue
      const device = this.outputDevices[id]
      if (device) sinks[Number(key.slice('destination:'.length))] = device
    }
    return sinks.length ? Array.from(sinks, (device) => device ?? '') : undefined
  }

  /** The input device that the user chose for each audio input, by its node id. */
  inputDevices: Record<string, string> = {}

  /**
   * The devices to give the audio inputs of the code, by the order of its calls for them: the order
   * of the input nodes of the graph that is on screen, which is of the code.
   */
  #inputsOfGraph(): string[] | undefined {
    const ids = this.graph.nodes
      .filter((n) => n.type === 'MediaStreamAudioSourceNode')
      .map((n) => n.id)
    return ids.length ? inputsByCall(ids, this.#inputCalls, this.inputDevices) : undefined
  }

  /** The call for an audio input that made the stream of each input node, as the last run told. */
  #inputCalls: Record<string, number> = {}

  /** The PCM that the first context plays since the last call: for `capture.ts`. Nothing while nothing runs. */
  record(action: 'start' | 'drain' | 'stop') {
    return this.#sandbox?.record(action)
  }

  /** Moves what a destination plays to an output device, for the next run too. Returns why not. */
  async setSink(node: string, device: string) {
    const index = this.#contextOf(node)
    if (index === undefined) return undefined
    return await this.#sandbox?.setSink(device, index).catch(() => undefined)
  }

  /**
   * Returns why the value is not taken. Only what is playing can tell: while nothing plays it
   * goes into the code untried, as the controls only offer values that are taken.
   */
  async setProp(node: string, prop: string, value: Primitive, keep: boolean) {
    const stopped = 'run the code to change properties'
    if (!this.#sandbox) return undefined
    return this.#sandbox.setProp(node, prop, value, keep).catch(() => stopped)
  }

  /** Forgets what the last run said. */
  #reset(source: string, keep: boolean, graph = emptyGraph()) {
    if (!keep) {
      this.graph = graph
      this.live = {}
      this.#inputCalls = {}
    }
    this.says = {}
    this.errors = []
    this.instruments = []
    this.clips = []
    this.source = source
    this.ready = false
    this.pending = false
  }

  /**
   * Finds the graph of a document without playing it: it runs silently in a sandbox
   * of its own until all of the graph is there, and only then shows it. `keep` as
   * for `run`.
   */
  async warmup(source: string, keep = false) {
    this.#halt()
    this.#skeleton = this.#over = undefined
    this.#reset(source, keep)
    // a file that is loaded asks about its hosts as a run does: else its errors are all there is
    if (!keep) this.#forgetHosts()
    if (!(await this.#permit(source, true))) return
    let sandbox: Sandbox | undefined
    let skeleton: Skeleton | undefined
    try {
      sandbox =
        this.#warming =
        this.#last =
          createSandbox(source, {
            warmup: true,
            input: this.#inputFor(source),
            inputs: this.#inputsOfGraph(),
            ...this.#hosts(),
          })
      const found: Skeleton = { sandbox, source, graph: emptyGraph() }
      skeleton = this.#skeleton = found
      this.instruments = [...sandbox.instruments]
      this.loading = { found: 0 }
      const { graph, errors, refused } = await sandbox.warm((snapshot, progress) => {
        if (this.#warming !== sandbox) return
        found.graph = snapshot.graph
        this.loading = progress
      })
      if (this.#warming !== sandbox) return
      // hosts that the text built its addresses for were not seen before it ran: asked about now, and warmed up again with the answer
      if (await this.#restartForHosts(refused, () => void this.warmup(source, true))) {
        sandbox.dispose()
        // a warm-up that was begun again has its own state
        if (this.#warming === sandbox) this.#warming = this.loading = undefined
        return
      }
      const { nodes } = await sandbox.live()
      if (this.#warming !== sandbox) return
      this.graph = found.graph = graph
      // nothing sounded, so there is no signal to show
      this.live = Object.fromEntries(
        Object.entries(nodes).map(([id, node]) => [
          id,
          // nothing sounded, so no take is on: its start waits for a clock that does not run
          { ...node, signal: undefined, recorder: node.recorder && { open: [] } },
        ]),
      )
      this.errors = [...errors]
      this.ready = true
    } catch (error) {
      // one disposed by `stop` is not a failure
      if (sandbox && this.#warming !== sandbox) return
      // what was found before it failed
      if (skeleton?.graph.nodes.length) this.graph = skeleton.graph
      this.errors = [...this.errors, String(error)]
    }
    sandbox?.dispose()
    this.#warming = this.loading = undefined
  }

  /** What a run of the text is made with: the devices, the mix, and whether it is played, rendered offline, or stepped by the page. */
  #sandboxOptions(source: string, silent: boolean, mix: SandboxOptions['mix']) {
    const { render } = this
    return {
      sinks: this.#sinksOfGraph(),
      input: this.#inputFor(source),
      inputs: this.#inputsOfGraph(),
      silent,
      mix,
      recorders: this.#recorders && !render,
      offline: (this.offline && !silent) || render,
      offlineStep: render,
      offlineOutput: render,
      ...this.#hosts(),
    }
  }

  /**
   * Call from a click, so that audio is allowed to start. `keep` leaves the old
   * graph on screen until the new one is there, for a run after an edit. `silent` sends
   * nothing to the output; it is for the agent, and a run is heard unless it is asked. `ask` is
   * false where nobody can answer the question of a host outside the security policy: the run goes
   * on without it, and its errors say which line to add.
   */
  async run(source: string, keep = false, silent = false, ask = true) {
    // one that keeps the graph is made by the app after an edit: nobody asked for it
    if (!keep) this.#newRun()
    this.restarts++
    this.restartReason = this.#why
    this.#signalRestart(silent)
    this.#why = ''
    // the graph on screen is of this very text: it stays until the run has its own
    keep ||= this.ready && this.source === source
    const settling = keep && this.ready
    this.#halt()
    // of the graph on screen, so that a run is muted from its first sound
    const mix = this.#mix(source)
    this.#over = this.#skeletonOf(source)
    this.#reset(source, keep, this.#merged(emptyGraph()))
    this.settling = settling
    // hosts outside the policy are asked about before anything runs
    if (!(await this.#permit(source, ask))) {
      this.settling = false
      return
    }
    const again = () => void this.run(source, true, silent, this.#asks)
    let sandbox: Sandbox | undefined
    try {
      sandbox =
        this.#sandbox =
        this.#last =
          createSandbox(source, this.#sandboxOptions(source, silent, mix))
      sandbox.onTake((take) => this.onTake?.(take))
      sandbox.onOffline((event) => this.#rendered(sandbox!, event))
      this.instruments = [...sandbox.instruments]
      this.silent = silent
      this.playing = true
      if (!this.#over && sandbox.instruments.length) void this.#warmBeside(source, sandbox)
      const first = await sandbox.run()
      if (this.#sandbox !== sandbox) return
      if (await this.#restartForHosts(first.refused, again)) return
      let { graph, version } = first
      this.graph = this.#merged(graph)
      this.#learn(source)
      this.#sendMix()
      this.ready = true
      this.settling = false
      this.errors = this.#errorsOf(first)
      /** Looks at what the patch does once. False when the run is over (it was started again). */
      const box = sandbox
      const poll = async (): Promise<boolean> => {
        const live = await box.live([...this.wanted(), ...this.watched])
        if (live.version !== version) {
          ;({ graph, version } = await box.snapshot())
          this.graph = this.#merged(graph)
          this.#learn(this.source!)
          this.#sendMix()
          return poll() // the live values are keyed by the old graph
        }
        if (await this.#restartForHosts(live.refused, again)) return false
        this.#show(live)
        return true
      }
      // a render asks for each frame itself, by `poll`
      if (this.render) {
        this.#pollOnce = poll
        return
      }
      while (this.#sandbox === sandbox) {
        if (!(await poll())) return
        await new Promise((r) => setTimeout(r, INTERVAL))
      }
    } catch (error) {
      // a disposed sandbox that was replaced is not a failure
      if (sandbox && this.#sandbox !== sandbox) return
      this.errors = [...this.errors, String(error)]
      this.#halt()
    }
  }
}
