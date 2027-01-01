// oxlint-disable-next-line typescript/triple-slash-reference -- an import would load it
/// <reference path="./virtual.d.ts" />
// Runs user code in an iframe and reports the audio graph.
import {
  buildGraph,
  instrumentsOf,
  mixOf,
  withEvents,
  stripMeta,
  type Graph,
  type Instrument,
  type Mix,
  type NodeLive,
  type Primitive,
  type Report,
  type ScopeData,
  type SourceSite,
  sliderReads,
  variableSlidersOf,
} from '@wada-wada/graph'
import { argumentsFor, type Note } from '@wada-wada/runtime/roles'
import {
  planExtension,
  requestsOf,
  splitFiles,
  type HostRequest,
  trace,
  type SourceNumber,
  type SourceString,
  type TracedStatement,
  type TraceIds,
} from '@wada-wada/trace'
import { frame } from './frame.ts'
import { readings } from './frame-readings.ts'
import { taps } from './frame-taps.ts'
import { offlineDriver, offlineStepper, virtualTimers } from './frame-offline.ts'
import { libraries } from './libraries.ts'
import { libraryOf } from '@wada-wada/runtime/specifiers'
import { DEFAULT_LIBRARIES, librariesFor, type Libraries } from './library-registry.ts'
import { allows, cspOf, DEFAULT_POLICY, lineFor, parsePolicy, type PolicyLine } from './policy.ts'
import type {
  ClipLive,
  TransportLive,
  ClipNote,
  FrameLive,
  FrameState,
  FrameStatus,
  GuiPart,
  MidiMessage,
  RecordAction,
  RecordReply,
  Request,
  TakeEvent,
  OfflineAdvanced,
  OfflineEvent,
} from './protocol.ts'

export type {
  ClipLive,
  ClipNote,
  TransportLive,
  GuiPart,
  MidiMessage,
  Note,
  RecordAction,
  RecordReply,
  TakeEvent,
  OfflineAdvanced,
  OfflineEvent,
}

export interface Snapshot extends FrameStatus {
  graph: Graph
}

/** How far a warm-up is. */
export interface Progress {
  /** How many of the places in the code that make a node have made one. */
  found: number
  /** How many such places there are. Not known when a library can make nodes too. */
  expected?: number
}

/** One node output to look at. */
export interface ScopeTarget {
  node: string
  output: number
  /** Left and right apart too, for the stereometer. */
  stereo?: boolean
  /** Its loudness too. */
  loudness?: boolean
}

export const scopeId = ({ node, output }: ScopeTarget) => `${node}|${output}`

export interface Live extends FrameStatus {
  /** By node id. */
  nodes: Record<string, NodeLive>
  /** By `scopeId`. */
  scopes: Record<string, ScopeData>
  /** Patterns made with `@wada-wada/runtime` that can be started and stopped. */
  clips: ClipLive[]
  /** Transports made with `@wada-wada/transport`, in the order of the code. */
  transports: TransportLive[]
  /** The notes that clips made since the last call. */
  notes: ClipNote[]
  /** What plugins sent as MIDI since the last call: the node is its id in the graph. */
  midi: MidiMessage[]
  /** What each tagged `console.info` said last, by id. */
  says: Record<string, string>
}

export interface Update {
  /** With source links into the new text. */
  graph: Graph
  /** False when a changed number will likely not be read again before a new run. */
  heard: Promise<boolean>
}

export interface Sandbox {
  /** Resolves when the top level of the code has finished. Errors in it are in the snapshot. */
  run(): Promise<Snapshot>
  snapshot(): Promise<Snapshot>
  /**
   * Runs a warm-up sandbox until it has found its graph: after the run, calls each
   * instrument once, then asks again until every place in the code that makes a node
   * or a connection has done so. With a library, or code that never runs, until no
   * node or link came for `quiet` ms, or `cap` ms have passed. `onsnapshot` gets
   * the graph after the run and as it grows.
   */
  warm(
    onsnapshot?: (snapshot: Snapshot, progress: Progress) => void,
    limits?: { quiet?: number; cap?: number },
  ): Promise<Snapshot>
  /**
   * What changes while playing, cheap enough to ask many times a second. Scopes
   * not asked for are closed. Take a new snapshot when `version` changes.
   */
  live(scopes?: ScopeTarget[]): Promise<Live>
  /**
   * Sets a property of the newest instance of a node. Without `keep` it only
   * tries the value. Returns why it is not taken, also when it could not be tried.
   */
  setProp(node: string, prop: string, value: Primitive, keep: boolean): Promise<string | undefined>
  /** Opens or closes the GUI of a module, one at a time. Answers why not, if it cannot. */
  gui(node: string, open: boolean): Promise<string | undefined>
  /** Shows or hides a part of the GUI that is open (`FrameStatus.gui.parts`). */
  guiPart(part: string, on: boolean): Promise<void>
  /** What is shown of the parts of the GUIs, as the app kept it: sent before one is opened. */
  guiView(view: Record<string, boolean>): Promise<void>
  /** What a module says of itself, as the lines of a table: its name, version and what it is for. */
  info(node: string): Promise<[string, string][]>
  /** The state of a module as it is now (what `getState` says), or nothing when it has none to give. */
  state(node: string): Promise<unknown>
  /** The frame is over this place of the page, for the GUI that is open; none: out of sight. */
  place(place: Place | undefined): void
  /**
   * Changes a parameter of what is playing, without changing the document. Only
   * the newest instance of the node gets it.
   */
  setParam(node: string, param: string, value: number): Promise<void>
  /**
   * Moves the contexts of the code to the output device of this name, `''` being the
   * default one. Returns why it cannot, if so. With an `index` only the context made in that place
   * moves, and the others keep their devices.
   */
  setSink(device: string, index?: number): Promise<string | undefined>
  /** What the first context plays, as blocks of PCM: `start`, then `drain` often, then `stop`. A spike, see `capture.ts` of the app. */
  record(action: RecordAction): Promise<RecordReply>
  /**
   * Mutes and solos, in place of what was before, with groups of node keys as
   * `mixGroups` makes them.
   */
  setMix(mix: Mix): Promise<void>
  /** Lets recorders of the code make takes, or not: the ones that are on go on. */
  setRecorders(on: boolean): Promise<void>
  /**
   * Takes over an edited document without running it again: after changed numbers
   * or metadata block, or strings that `applied` answers for. Numbers inside functions are read by the running code from
   * then on. Returns `undefined` when the edit needs a new run. Works after
   * `dispose` too. A number that changed outside a function is not read again, so the edit
   * is not `heard`, unless `applied` says that the caller put the new value in place itself:
   * it is asked, with the new graph, for the start of each such number or string in the new
   * document.
   */
  update(document: string, applied?: (graph: Graph) => Iterable<number>): Update | undefined
  /**
   * As `extend` for a sandbox that is not heard from: the source links of its graph go to the new
   * text, and nothing runs. `undefined` when the text is not one that only has more.
   */
  relink(document: string): Graph | undefined
  /**
   * Takes over a document that is the one that plays with more statements, without running it
   * again: they run in a module of their own that has the names of the first.
   * A string at once when the edit is more than that, saying why: nothing was run, and the
   * document is to be run again. Else a promise of the update, which rejects when the new code
   * could not run.
   */
  extend(document: string): Promise<Update> | string
  /**
   * Gives the running code another value for the number at this place of the
   * document, without changing the document. Only does something inside functions.
   */
  preview(start: number, value: number): Promise<void>
  /** Gives a slider variable of the running code another value. */
  setVariable(name: string, value: number): Promise<void>
  /** The instruments of the document the sandbox was made for. */
  readonly instruments: readonly Instrument[]
  /**
   * Plays an instrument now. Resolves to the voice of a note that lasts until it is
   * released, `undefined` for a one-shot, or when the instrument threw an error,
   * which is then in the `errors` of the next `live`.
   */
  play(name: string, note?: Note): Promise<number | undefined>
  /**
   * Starts or stops a clip from `live().clips` on the next cycle of its clock, or at
   * once for a clip with quantize 0.
   */
  clip(id: number, action: 'start' | 'stop'): Promise<void>
  /** The take of a stream out, as `record` is that of the output. */
  streamRecord(node: string, action: RecordAction): Promise<RecordReply>
  /** Hears the takes that recorders of the code finish. Returns what stops listening. */
  onTake(listener: (take: TakeEvent) => void): () => void
  /** Renders a stepped render (`offlineStep`) up to `seconds`: answers where it is, at or one quantum after. */
  advance(seconds: number): Promise<OfflineAdvanced>
  /** Hears how a render goes (`offline`). Returns what stops listening. */
  onOffline(listener: (event: OfflineEvent) => void): () => void
  /** Starts a take of a recorder of the code, or ends the ones that are on. Says why not. */
  recorderTake(node: string, action: 'start' | 'stop', name?: string): Promise<string | undefined>
  /**
   * Plays or pauses the element of a media element node (`state`: `playing` or `paused`), or sets its `position` in
   * seconds, `playbackRate` or `loop`. The code is not changed.
   */
  media(node: string, name: string, value?: Primitive): Promise<void>
  /** Plays or stops a transport from `live().transports`, or sets its tempo (`value`, in BPM). */
  transport(id: number, action: 'play' | 'stop' | 'tempo', value?: number): Promise<void>
  /** Lets go of the voice of a played note. */
  release(voice: number): Promise<void>
  /** A MIDI message to a plugin that takes it, by its node id in the graph. */
  sendMidi(node: string, bytes: number[]): Promise<void>
  /** Starts audio. Call it from a click or key press. */
  resume(): Promise<void>
  dispose(): void
}

export interface SandboxOptions {
  /** How long to wait for an answer before giving up, in ms. */
  timeout?: number
  /**
   * How long to wait for the end of the top level of the code, which may be waiting for files from the net. As
   * `timeout` unless it is more.
   */
  runTimeout?: number
  /**
   * Special handling for code that uses libraries, on by default: Tone.js gets a
   * plain AudioContext and its nodes are named after its objects, and nodes made
   * at different places inside a library stay separate.
   */
  libraryTweaks?: boolean
  /**
   * Run only to find the graph: audio stays suspended, so nothing is heard, while
   * `currentTime` still counts. Such a sandbox is never used to play.
   */
  warmup?: boolean
  /**
   * The name of the output device of the contexts that the code makes. A sandbox with
   * one has the origin of the page, and can reach it: that is the price of the browser
   * letting it use the device. Moving to or from the default needs a new sandbox.
   */
  sink?: string
  /**
   * The code uses an audio input (`getUserMedia`). A browser lets only a page with a real origin
   * ask for the microphone, so, like with `sink`, the sandbox has the origin of the page and can
   * reach it. Moving to or from it needs a new sandbox.
   */
  input?: boolean
  /** The output device of each context, by the order they are made in, over `sink`. */
  sinks?: string[]
  /** The device of each audio input, by the order of the calls that ask for it, see `Request`. */
  inputs?: string[]
  /** The libraries that code may import by name, see `library-registry.ts`. Those of this repository if not given. */
  libraries?: Libraries
  /** The hosts that the code may load from, see `policy.ts`. The default policy if not given. */
  policy?: PolicyLine[]
  /** More hosts for this sandbox only, not part of the policy. */
  once?: PolicyLine[]
  /**
   * Nothing is sent to the output, but everything is measured as if it were: the contexts
   * the code makes have no output device. For checking a patch with nobody listening. A
   * browser that cannot do it says so in `errors`, and the output of its destination says
   * `silent: false`. It takes the place of `sink`.
   */
  silent?: boolean
  /** What is muted and soloed from the first sound on, see `setMix`. */
  mix?: Mix
  /** Recorders of the code make takes. Default yes; see `setRecorders`. */
  recorders?: boolean
  /**
   * The code is rendered, not played: its context is an offline one, its timers run on the time of the render, nothing is heard.
   * `onOffline` says how it goes. Takes of recorders come as always, `onTake`.
   */
  offline?: boolean
  /** How long a render may be, in seconds. Default 600. */
  offlineLimit?: number
  /** The page steps the render (`advance`) instead of it running by itself. Takes the place of waiting for `onOffline`. */
  offlineStep?: boolean
  /** With `offlineStep`: the output of the render is taken by the frame (`record('drain')`), and is nothing in the graph. */
  offlineOutput?: boolean
  /**
   * CSS custom properties (`--text`) that the page of the frame has: the colours of the app, which the panels that are
   * drawn there for a module take, so that the app is the one place that says them.
   */
  vars?: Record<string, string>
  /**
   * Keep the iframe on `dispose`, for the next sandbox. So it is anyway once the
   * browser asked for a tap in it, which a new one would need again.
   */
  keep?: boolean
}

const DEFAULT_LINES = parsePolicy(DEFAULT_POLICY).lines

/** What user code imports to get patterns and clocks, see `packages/runtime`. */

// Libraries may be imported from the hosts of the security policy, and no other host is allowed.
// User code can still send data to them in a URL. See doc/concept/architecture.md and `policy.ts`.
// Libraries such as Tone.js `fetch` their own blob URLs to load worklets.

// `import()` is written as text, because bundlers rewrite it in real code.
const text = (fn: unknown) => String(fn).replaceAll('</script', '<\\/script')
const page = (
  csp: string,
) => `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}">
<script>(${text(frame)})((url) => import(url), ${text(libraries)}, ${text(mixOf)}, ${text(readings)}, ${text(taps)}, ${text(virtualTimers)}, ${text(offlineDriver)}, ${text(offlineStepper)})</script>`

/**
 * The code of a document traced, with what is known of it before it runs. `ids` for a text
 * whose code already runs, with sites and numbers in another order than the text has them.
 */
function prepare(document: string, ids?: TraceIds) {
  let code = ''
  let scope: string[] = []
  let tail = ''
  let sites: SourceSite[] = []
  let numbers: SourceNumber[] = []
  let strings: SourceString[] = []
  let makes: number[] = []
  let connects: number[] = []
  let source = ''
  let statements: TracedStatement[] = []
  /** index.js with its numbers and strings blanked out. */
  let shape = ''
  const files: Record<string, string> = {}
  const requests: HostRequest[] = []
  for (const section of splitFiles(stripMeta(document))) {
    requests.push(...requestsOf(section.source))
    if (section.file !== 'index.js') {
      files[section.file] = section.source.trimEnd()
      continue
    }
    ;({ code, scope, tail, sites, numbers, strings, makes, connects, statements } = trace(
      section,
      ids,
    ))
    source = section.source
    let at = 0
    const blanks = [
      ...numbers.map((n) => ({ ...n, mark: '#' })),
      ...strings.map((s) => ({ ...s, mark: '$' })),
    ].toSorted((a, b) => a.start - b.start)
    for (const { start, end, mark } of blanks) {
      shape += `${section.source.slice(at, start - section.offset)}${mark}`
      at = end - section.offset
    }
    shape = (shape + section.source.slice(at)).trimEnd()
  }
  return {
    code,
    scope,
    tail,
    sites,
    numbers,
    strings,
    makes,
    connects,
    // what comes from a URL can make nodes of its own
    foreign: requests.some((r) => r.role === 'script'),
    shape,
    files,
    document,
    source,
    statements,
    ids: {
      sites: ids?.sites ?? sites.map((_, i) => i),
      numbers: numbers.map((n) => n.id),
    },
    /** The place of each statement in the order that they ran in. */
    ranks: statements.map((_, i) => i),
    /** The ids that no site and no number has had. */
    free: { sites: sites.length, numbers: numbers.length },
    instruments: instrumentsOf(document),
  }
}

// Invisible, but still rendered and on screen: Chrome slows the timers of a hidden or
// scrolled away cross-origin iframe to about once a second.
const HIDDEN =
  'position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none'
// Over the button that the page draws, and not seen: the tap has to be in the frame,
// while what is seen is of the page, with its styles and fonts, which the frame cannot load.
const PLACE =
  'position:fixed;left:50%;top:50%;width:220px;height:56px;transform:translate(-50%,-50%);' +
  'z-index:2147483647'
const OVER = `${PLACE};border:0;margin:0;opacity:0`

/** What `gui` answers for a module that has none to show. */
export const NO_GUI = 'no gui'

export interface Place {
  x: number
  y: number
  width: number
  height: number
  /** The layer of the frame: above the window that it is over, which is below the menu. */
  layer?: number
}

/**
 * How the frame is: over the button of a blocked audio, which has to take the tap first; else over
 * the window of a GUI, above the panels of the page (11); else out of sight.
 */
export const frameStyleOf = (placed: Place | undefined, face: boolean) => {
  if (face) return OVER
  if (!placed) return HIDDEN
  const { x, y, width, height, layer = 12 } = placed
  return `position:fixed;left:${x}px;top:${y}px;width:${width}px;height:${height}px;border:0;margin:0;color-scheme:dark;z-index:${layer}`
}
/** A quoted URL of a library, of the web. */
const LIBRARY_URL =
  /(['"])(https:\/\/(?:cdn\.jsdelivr\.net\/npm|cdnjs\.cloudflare\.com\/ajax\/libs)\/[^'"#\s]+)\1/g

/** A frame that a tap has let play, kept for the next sandbox. */
let spare: Frame | undefined

/** An iframe with its channel. It outlives a sandbox when it is kept. */
interface Frame {
  /** The policy that the page of the frame was made with: it cannot change. */
  csp: string
  iframe: HTMLIFrameElement
  port: MessagePort
  /** By id of the request. */
  waiting: Map<number, { resolve: (value: any) => void; reject: (e: Error) => void }>
  nextId: number
  /** How many sandboxes have had it. */
  runs: number
  /** A tap was asked for in it, which a new frame would ask again. */
  tapped: boolean
  /** Who hears the takes of recorders of the code. */
  takes: Set<(take: TakeEvent) => void>
  /** Who hears how a render goes. */
  renders: Set<(event: OfflineEvent) => void>
  /** A recorder was made in it: ending it waits for the takes to be sent. */
  recorded: boolean
  ready: Promise<void>
  remove(): void
  /** Ends what runs in it, and keeps it. */
  park(): void
}

/** How long leaving a frame waits for the takes of recorders to be sent, in ms. */
const END_LIMIT = 1500

/** A device or an input needs the origin of the page. */
const isShared = (
  sink: string | undefined,
  input: boolean | undefined,
  sinks: string[] | undefined,
) => !!(sink || input || sinks?.some(Boolean))

function createFrame(csp: string, shared: boolean): Frame {
  const iframe = document.createElement('iframe')
  // A browser lets only a page of a real origin use an output device, so a sandbox
  // with a device shares the origin of the app. Without one it has none of its own.
  iframe.setAttribute('sandbox', shared ? 'allow-scripts allow-same-origin' : 'allow-scripts')
  // `microphone` only does something with a real origin, and without one `getUserMedia` fails
  iframe.allow = shared ? 'autoplay; speaker-selection; microphone' : 'autoplay; speaker-selection'
  iframe.style.cssText = HIDDEN
  // a title would show as a tooltip over the GUI of a module that lies over the page: it is named for a screen reader only
  iframe.setAttribute('aria-label', 'wada-wada sandbox')
  iframe.dataset.wadaSandbox = ''
  iframe.tabIndex = -1
  iframe.srcdoc = page(csp)

  const channel = new MessageChannel()
  const port = channel.port1
  const waiting: Frame['waiting'] = new Map()
  let answered: () => void
  const ready = new Promise<void>((resolve) => (answered = resolve))
  const takes: Frame['takes'] = new Set()
  const renders: Frame['renders'] = new Set()
  port.addEventListener('message', ({ data }) => {
    // a take or a recorder is told by the frame as it happens, and answers nothing
    if (data.event === 'take') {
      for (const listener of takes) listener(data as TakeEvent)
      return
    }
    if (data.event === 'recorder') {
      frame.recorded = true
      return
    }
    if (data.event === 'offline') {
      for (const listener of renders) listener(data as OfflineEvent)
      return
    }
    if (data.id === 0) answered()
    waiting.get(data.id)?.resolve(data.value)
    waiting.delete(data.id)
  })
  port.start()
  iframe.addEventListener(
    'load',
    () => iframe.contentWindow!.postMessage('port', '*', [channel.port2]),
    { once: true },
  )
  document.body.append(iframe)

  const frame: Frame = {
    csp,
    iframe,
    port,
    waiting,
    takes,
    renders,
    recorded: false,
    nextId: 0,
    runs: 0,
    tapped: false,
    ready,
    remove() {
      port.close()
      iframe.remove()
    },
    park() {
      spare?.remove()
      spare = frame
      port.postMessage({ id: ++frame.nextId, request: { type: 'reset' } })
    },
  }
  return frame
}

type Prepared = ReturnType<typeof prepare>

/** What of an instrument the app goes by, by its name: where it is in the text may change. */
const signatures = ({ instruments }: Prepared) =>
  new Map(
    instruments.map(({ name, params, gate, pitch }) => [
      name,
      JSON.stringify([params, gate, pitch]),
    ]),
  )

/**
 * Clips in the order that the text makes them, which is how the graph counts those of one name:
 * one that was made anew while playing is the last to run, and not the last in the text.
 */
const inTextOrder = (clips: ClipLive[], { sites }: Prepared) => {
  const place = (clip: ClipLive) => sites[clip.site!]?.start ?? Infinity
  const ordered = clips.toSorted((a, b) => place(a) - place(b) || a.id - b.id)
  return ordered.map(({ id, name, state, cycle }) => ({ id, name, state, cycle }))
}

/** The sites in the code of an instrument, which makes voices wherever it is called from. */
function instrumentSites({ instruments, sites }: Prepared) {
  const names = new Set(instruments.map((i) => i.name))
  return sites.flatMap((s, i) => (s?.fn && names.has(s.fn) ? i : []))
}

/** The ids for the text of `next`: a statement that `old` has keeps its own, the rest get new. */
function idsFor(old: Prepared, next: Prepared, from: (number | undefined)[], reshaped: number[]) {
  const free = { ...old.free }
  const fill = (kind: 'sites' | 'numbers') => {
    const ids: number[] = []
    for (const [i, statement] of next.statements.entries()) {
      const fresh = from[i] === undefined || (kind === 'numbers' && reshaped.includes(i))
      const was = fresh ? undefined : old.statements[from[i]!]![kind][0]
      const [start, end] = statement[kind]
      for (let at = start; at < end; at++)
        ids[at] = was === undefined ? free[kind]++ : old.ids[kind][was + at - start]!
    }
    return ids
  }
  return { ids: { sites: fill('sites'), numbers: fill('numbers') } satisfies TraceIds, free }
}

/** The code of the added statements, each on the line that it has in the text. */
function codeOfAdded(statements: TracedStatement[]) {
  let code = ''
  let line = 0
  for (const statement of statements) {
    code += `${'\n'.repeat(Math.max(0, statement.line - line))}${statement.code};`
    line = statement.line + statement.code.split('\n').length - 1
  }
  return code
}

/**
 * The code that takes back what is gone from the text, before the added statements. In a block,
 * as they may declare a name again.
 */
function codeOfUndo(undo: string[], scope: string[]) {
  if (!undo.length) return ''
  // one cut may cover another, which then throws
  const tried = undo.map((u) => `try { ${u} } catch {}`).join(' ')
  return `{ const { ${scope.join(', ')} } = __w.scopeNow(); ${tried} }`
}

/** How many sites a statement has. */
const siteCount = ({ sites }: TracedStatement) => sites[1] - sites[0]

/**
 * The new text of a document that plays, named as what runs names it, and the code that the text
 * has more. A string says why the document is to be run again.
 */
function extension(old: Prepared, document: string) {
  let next: Prepared
  try {
    next = prepare(document)
  } catch (error) {
    return `the new text does not parse: ${(error as Error).message}`
  }
  if (JSON.stringify(next.files) !== JSON.stringify(old.files))
    return 'a file of the document changed'
  if (next.foreign) return 'the document imports code from a URL'
  const [was, now] = [signatures(old), signatures(next)]
  const changed = [...now].find(([name, sig]) => was.has(name) && was.get(name) !== sig)
  if (changed) return `the instrument '${changed[0]}' was changed`
  const leaving = [...was.keys()].filter((name) => !now.has(name))
  const plan = planExtension(old.source, old.ranks, next.source, leaving)
  if ('reason' in plan) return plan.reason
  // only a statement that comes or goes can bring an instrument or take one away
  const marked =
    [...now.keys()].find((name) => !was.has(name) && !plan.declares.includes(name)) ??
    leaving.find((name) => !plan.dropped.includes(name))
  if (marked) return `'${marked}' became an instrument, or is one no more`
  const uneven = plan.reshaped.find(
    (i) => siteCount(next.statements[i]!) !== siteCount(old.statements[plan.from[i]!]!),
  )
  if (uneven !== undefined) return 'the options of a node call something'
  const { ids, free } = idsFor(old, next, plan.from, plan.reshaped)
  const named = prepare(document, ids)
  named.ranks = plan.ranks
  named.free = free
  const added = named.statements.filter((_, i) => plan.from[i] === undefined)
  // the names that stay: those that the added statements declare are theirs
  const declared = new Set(plan.declares)
  const imports = old.scope.filter((n) => named.scope.includes(n) && !declared.has(n))
  const last = plan.after.map((statement) => `\n;${statement};`).join('')
  const code = codeOfUndo(plan.undo, old.scope) + codeOfAdded(added) + last
  return { next: named, code, imports, names: named.scope.filter((n) => !imports.includes(n)) }
}

/**
 * The report without the nodes and cables whose line is gone: a site is kept by its id, so one
 * that is taken out leaves a hole in the table.
 */
function present(report: Report, sites: SourceSite[]): Report {
  const has = (site: number) => sites[site] !== undefined
  // also what a call that is gone made, as the nodes of a class
  const nodes = report.nodes.filter(
    (n) => (n.site === undefined || has(n.site)) && (n.nest ?? []).every(has),
  )
  const gone = new Set(report.nodes.filter((n) => !nodes.includes(n)).map((n) => n.key))
  // nor what a line that is gone did to a node that stays
  const values = nodes.map((node) => {
    const params = Object.entries(node.params).flatMap(([name, use]) => {
      const left = use.sites.filter(has)
      return use.sites.length && !left.length ? [] : [[name, { ...use, sites: left }] as const]
    })
    const props = Object.entries(node.props).flatMap(([name, sites]) => {
      const left = sites.filter(has)
      return sites.length && !left.length ? [] : [[name, left] as const]
    })
    return { ...node, params: Object.fromEntries(params), props: Object.fromEntries(props) }
  })
  const edges = report.edges.flatMap((edge) => {
    if (gone.has(edge.from) || gone.has(edge.to)) return []
    const left = edge.sites.filter(has)
    return edge.sites.length && !left.length ? [] : [{ ...edge, sites: left }]
  })
  return { ...report, nodes: values, edges }
}

/**
 * One sandbox is one run of one document, in an iframe added to the page: a fresh one,
 * or one that an earlier sandbox needed a tap for, cleared of its run.
 * Throws a SyntaxError right away when the code can't be parsed.
 */
export function createSandbox(
  document_: string,
  {
    timeout = 5000,
    runTimeout = 0,
    libraryTweaks = true,
    warmup = false,
    sink,
    sinks,
    input,
    inputs,
    libraries: libraryList = DEFAULT_LIBRARIES,
    policy = DEFAULT_LINES,
    once = [],
    silent = false,
    mix,
    recorders = true,
    offline,
    offlineLimit,
    offlineStep,
    offlineOutput,
    vars,
    keep,
  }: SandboxOptions = {},
): Sandbox {
  let mixed: Mix = mix ?? { muted: [], soloed: [], bypassed: [] }
  let takesOn = recorders
  let current = prepare(document_)
  let { code } = current
  // runs after the imports, before anything else. No newline: line numbers stay.
  code = `__w.start();${code}${current.tail}`

  const csp = cspOf(policy, once)
  // with the origin of the page, for a device or an input: never shared with another run
  const shared = isShared(sink, input, sinks)
  const usable = !warmup && !shared && spare?.csp === csp ? spare : undefined
  if (usable) spare = undefined
  const host = usable ?? createFrame(csp, shared)
  const { iframe, port, waiting, ready } = host
  // a library that was loaded by an earlier run has to be loaded anew
  const run_ = host.runs++
  // but not ours: the app answers those with its own copy, by their address as it is
  if (run_)
    code = code.replace(LIBRARY_URL, (all, quote, url) =>
      libraryOf(url) ? all : `${quote}${url}#run=${run_}${quote}`,
    )

  let disposed: Error | undefined
  /** The ids of what this sandbox is waiting for. */
  const asked = new Set<number>()
  let face: HTMLButtonElement | undefined
  let placed: Place | undefined
  const layout = () => (iframe.style.cssText = frameStyleOf(placed, !!face))
  const offer = (blocked: boolean) => {
    if (blocked) host.tapped = true
    if (blocked === !!face) return
    if (!blocked) {
      face!.remove()
      face = undefined
      layout()
      // a tap moved the keyboard into the frame, where no key of the app is heard
      if (!placed && document.activeElement === iframe) {
        iframe.blur()
        window.focus()
      }
      return
    }
    face = document.createElement('button')
    face.className = 'wada-unlock'
    face.textContent = 'Tap to enable sound'
    face.tabIndex = -1
    face.style.cssText = PLACE
    iframe.before(face)
    layout()
  }

  const dispose = (reason?: Error) => {
    if (disposed) return
    disposed = reason ?? new Error('sandbox disposed')
    for (const id of asked) {
      waiting.get(id)?.reject(disposed)
      waiting.delete(id)
    }
    asked.clear()
    placed = undefined
    offer(false)
    layout()
    const leave = () => {
      host.takes.clear()
      host.renders.clear()
      // one that did not answer is stuck, and one with the origin of the page is not shared
      if (reason || warmup || shared || !(keep || host.tapped)) host.remove()
      else host.park()
    }
    // a render that is left is not finished: its takes are never begun or ended, and nothing of them is saved
    if (reason || !host.recorded || offline) return leave()
    // takes that are on are ended and sent first: the frame says so when they are
    const id = ++host.nextId
    const done = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, END_LIMIT)
      host.waiting.set(id, {
        resolve: () => (clearTimeout(timer), resolve()),
        reject: () => resolve(),
      })
    })
    port.postMessage({ id, request: { type: 'recorderEnd' } })
    void done.then(leave)
  }

  const expect = <T>(id: number, limit = timeout) =>
    new Promise<T>((resolve, reject) => {
      if (disposed) return reject(disposed)
      asked.add(id)
      // a run that never answers, such as an endless loop, ends the sandbox
      const timer = setTimeout(
        () => dispose(new Error(`no answer from the sandbox in ${limit} ms`)),
        limit,
      )
      const done = () => (clearTimeout(timer), asked.delete(id))
      waiting.set(id, {
        resolve: (value) => (done(), resolve(value)),
        reject: (error) => (done(), reject(error)),
      })
    })

  // the first answer of a new frame is that it is there, which a broken one never gives
  const loaded = usable ? ready : expect<void>(0)
  loaded.catch(() => {}) // reported by whoever asks next

  const ask = async <T>(request: Request, limit?: number) => {
    if (disposed) throw disposed
    await loaded
    const id = ++host.nextId
    const answer = expect<T>(id, limit)
    if (!disposed) port.postMessage({ id, request })
    return answer
  }

  let graph: Graph = { nodes: [], edges: [] }
  let report: Report = { contexts: [], nodes: [], edges: [] }
  /** What the report has of the text as it is now: not what was taken out of it while it played. */
  const built = () =>
    withEvents(buildGraph(present(report, current.sites), current.sites), current.document)
  const toSnapshot = ({ report: next, ...rest }: FrameState): Snapshot => {
    report = next
    graph = built()
    return { graph, ...rest }
  }

  const live = async (targets: ScopeTarget[] = []): Promise<Live> => {
    const known = targets.flatMap((target) => {
      const key = graph.nodes.find((n) => n.id === target.node)?.key
      const { output, stereo, loudness } = target
      return key ? { target, key, output, stereo, loudness } : []
    })
    const answer = await ask<FrameLive>({
      type: 'live',
      scopes: known.map(({ key, output, stereo, loudness }) => ({ key, output, stereo, loudness })),
    })
    offer(answer.blocked)
    const nodes: Live['nodes'] = {}
    for (const { id, key } of graph.nodes) {
      const node = answer.nodes[key]
      if (node) nodes[id] = node
    }
    const scopes: Live['scopes'] = {}
    for (const { target, key, output } of known) {
      const data = answer.scopes[`${key}|${output}`]
      if (data) scopes[scopeId(target)] = data
    }
    // from the node of the frame to that of the graph
    const midi = answer.midi.flatMap((m) => {
      const id = graph.nodes.find((n) => n.key === m.node)?.id
      return id ? [{ ...m, node: id }] : []
    })
    return { ...answer, clips: inTextOrder(answer.clips, current), nodes, scopes, midi }
  }

  const change = (values: [number, number][]) => ask<number[]>({ type: 'numbers', values })
  const setVariable = (name: string, value: number) => ask<void>({ type: 'variable', name, value })

  // sites and numbers are known by index, so all but the numbers must be as it was
  const update = (
    document: string,
    applied?: (graph: Graph) => Iterable<number>,
  ): Update | undefined => {
    let next: ReturnType<typeof prepare>
    try {
      next = prepare(document, current.ids)
    } catch {
      return undefined
    }
    next.ranks = current.ranks
    next.free = current.free
    const same =
      next.shape === current.shape &&
      next.strings.length === current.strings.length &&
      JSON.stringify(next.files) === JSON.stringify(current.files)
    if (!same) return undefined
    const differing = next.numbers.filter((n, i) => n.value !== current.numbers[i]!.value)
    // a string that changed is taken only when the caller puts it in place
    const retyped = next.strings.filter((s, i) => s.value !== current.strings[i]!.value)
    const nextGraph = withEvents(buildGraph(present(report, next.sites), next.sites), next.document)
    const live = differing.filter((n) => n.live)
    // the others are not read again, unless the caller applied them
    const rest = live.length === differing.length ? [] : differing.filter((n) => !n.live)
    const covered = new Set(rest.length || retyped.length ? (applied?.(nextGraph) ?? []) : [])
    if (retyped.some((s) => s.repeats || !covered.has(s.start))) return undefined
    current = next
    graph = nextGraph
    // the number of a slider is given to its variable; what ran once, or a param that the
    // caller did not set, does not hear it
    const sliders = new Map(variableSlidersOf(next.document).map((s) => [s.start, s.name]))
    const unheard = rest.filter((n) => {
      const name = sliders.get(n.start)
      if (name === undefined) return !covered.has(n.start)
      void setVariable(name, n.value).catch(() => {})
      const { params, once } = sliderReads(next.document, name)
      return once || (params > 0 && !covered.has(n.start))
    })
    const heard = !live.length
      ? Promise.resolve(true)
      : change(live.map((n) => [n.id, n.value])).then(
          (once) => !once.length,
          () => true, // stopped: the next run reads them
        )
    return { graph, heard: heard.then((all) => all && !unheard.length) }
  }

  // one after the other: the frame must have loaded one before it starts the next
  let extending: Promise<unknown> = Promise.resolve()

  const extend = (document: string): Promise<Update> | string => {
    const old = current
    const found = extension(old, document)
    if (typeof found === 'string') return found
    const { next, code: added, imports, names } = found
    current = next
    const answer = extending.then(async () => {
      const libraries = await librariesFor(libraryList, added)
      const voiced = instrumentSites(next)
      return ask<FrameState>({
        type: 'extend',
        code: added,
        imports,
        names,
        libraries,
        instrumentSites: voiced,
      })
    })
    extending = answer.catch(() => {})
    return answer.then(
      (state) => ({ graph: toSnapshot(state).graph, heard: Promise.resolve(true) }),
      (error) => {
        current = old
        throw error
      },
    )
  }

  const relink = (document: string): Graph | undefined => {
    const found = extension(current, document)
    if (typeof found === 'string') return undefined
    current = found.next
    graph = built()
    return graph
  }

  const run = async () => {
    const { files } = current
    // only code that imports it pays for sending it
    const libraries = await librariesFor(libraryList, code)
    // what an instrument makes is a voice, also when setup plays it: as in a warm-up
    const meter = (await import('virtual:wada-loudness')).default
    return toSnapshot(
      await ask<FrameState>(
        {
          type: 'run',
          code,
          files,
          libraryTweaks,
          libraries,
          meter,
          warmup,
          instrumentSites: instrumentSites(current),
          sink: silent ? '' : (sink ?? ''),
          sinks: silent ? [] : sinks,
          inputs,
          silent,
          recorders: takesOn,
          offline,
          offlineLimit,
          offlineStep,
          offlineOutput,
          mix: mixed,
          vars,
        },
        Math.max(timeout, runTimeout),
      ),
    )
  }
  const snapshot = async () => toSnapshot(await ask<FrameState>({ type: 'report' }))

  const play = async (name: string, { note, velocity, duration }: Note = {}, silent = false) => {
    const instrument = current.instruments.find((i) => i.name === name)
    if (!instrument) throw new Error(`no instrument named "${name}"`)
    // the frame knows the time
    const args = argumentsFor(
      instrument.params.map((p) => p.role),
      'time' as const,
      { note, velocity, duration },
    )
    return ask<number | undefined>({ type: 'play', name, args, silent })
  }
  const release = (voice: number) => ask<void>({ type: 'release', voice })
  const sendMidi = async (node: string, bytes: number[]) => {
    const key = graph.nodes.find((n) => n.id === node)?.key
    if (key) await ask<void>({ type: 'midi', key, bytes })
  }

  /** What the code can make, held against what it has made. */
  const progress = () => {
    const { makes, connects, foreign, files } = current
    const seen = new Set([
      ...report.nodes.map((n) => n.site),
      ...report.edges.flatMap((e) => e.sites),
    ])
    // a connect that a node forwards to an inner one makes its edge somewhere else
    const ran = new Set(report.reached)
    // connects count too: with only nodes it sat full while the edges were still being waited for
    const found =
      makes.filter((site) => seen.has(site)).length +
      connects.filter((site) => seen.has(site) || ran.has(site)).length
    // nothing can come of a text that has no place to make a node or a link, no file besides
    // and no code from a URL, as when the last node was deleted: no need to wait for it
    const bare = !foreign && !makes.length && !connects.length && !Object.keys(files).length
    // nothing to hold it against: no node-making place that we can tell
    const expected = bare
      ? 0
      : foreign || !makes.length
        ? undefined
        : makes.length + connects.length
    const done = found === expected
    return { shown: { found, expected }, done }
  }

  const warm: Sandbox['warm'] = async (onsnapshot, { quiet = 2500, cap = 10_000 } = {}) => {
    const started = performance.now()
    let latest = await run()
    onsnapshot?.(latest, progress().shown)
    // no timer reaches what is played from a keyboard
    for (const { name } of current.instruments) {
      const voice = await play(name, {}, true)
      if (voice !== undefined) await release(voice)
    }
    const size = () => latest.graph.nodes.length + latest.graph.edges.length
    let { version } = latest
    // what the instruments made
    latest = await snapshot()
    if (latest.version !== version) onsnapshot?.(latest, progress().shown)
    version = latest.version
    let count = size()
    let grown = performance.now()
    while (
      !progress().done &&
      performance.now() - grown < quiet &&
      performance.now() - started < cap
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      latest = await snapshot()
      if (latest.version !== version) onsnapshot?.(latest, progress().shown)
      version = latest.version
      if (size() !== count) grown = performance.now()
      count = size()
    }
    return latest
  }

  return {
    setParam: async (node, param, value) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      if (key) await ask<void>({ type: 'set', key, param, value })
    },
    setProp: async (node, prop, value, keep) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key
        ? ask<string | undefined>({ type: 'setProp', key, prop, value, keep })
        : 'no node is there to try it on'
    },
    place: (place) => {
      if (disposed) return
      placed = place
      layout()
    },
    gui: async (node, open) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key
        ? ask<string | undefined>({
            type: 'gui',
            key,
            open,
            // what draws the parameters of a module that has none of its own: the frame keeps it once it has it
            // the libraries that make windows are loaded in the frame whenever one is opened
            ...(open ? { libraries: await librariesFor(libraryList, '', { gui: true }) } : {}),
          })
        : 'no node is there to show a GUI of'
    },
    guiPart: async (part, on) => {
      await ask<void>({ type: 'guiPart', part, on })
    },
    guiView: async (view) => {
      await ask<void>({ type: 'guiView', view })
    },
    info: async (node) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key
        ? ask<[string, string][]>({
            type: 'info',
            key,
            libraries: await librariesFor(libraryList, '', { gui: true }),
          })
        : []
    },
    state: async (node) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key ? ask<unknown>({ type: 'state', key }) : undefined
    },
    setRecorders: async (on) => {
      takesOn = on
      await ask<void>({ type: 'recorders', on })
    },
    setMix: async (next) => {
      mixed = next
      await ask<void>({ type: 'mix', mix: next })
    },
    record: (action) => ask<RecordReply>({ type: 'record', action }),
    setSink: async (device, index) => {
      const why = await ask<string | undefined>({ type: 'sink', device, index })
      if (why) return why
      if (index === undefined) {
        sink = device
        sinks = []
      } else sinks = Object.assign([...(sinks ?? [])], { [index]: device })
    },
    update,
    extend,
    relink,
    setVariable: (name, value) => setVariable(name, value).catch(() => {}),
    preview: async (start, value) => {
      const found = current.numbers.find((n) => n.start === start && n.live)
      if (found) await change([[found.id, value]])
    },
    run,
    snapshot,
    warm,
    live,
    get instruments() {
      return current.instruments
    },
    play: (name, note) => play(name, note),
    clip: (id, action) => ask<void>({ type: 'clip', id, action }),
    onTake: (listener) => {
      host.takes.add(listener)
      return () => host.takes.delete(listener)
    },
    advance: (seconds) => ask<OfflineAdvanced>({ type: 'offlineAdvance', seconds }),
    onOffline: (listener) => {
      host.renders.add(listener)
      return () => host.renders.delete(listener)
    },
    recorderTake: async (node, action, name) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key ? ask<string | undefined>({ type: 'recorderTake', key, action, name }) : 'no node'
    },
    streamRecord: async (node, action) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      return key
        ? ask<RecordReply>({ type: 'streamRecord', key, action })
        : { rate: 0, chunks: [], ended: true, error: 'no node' }
    },
    media: async (node, name, value) => {
      const key = graph.nodes.find((n) => n.id === node)?.key
      if (key) await ask<void>({ type: 'media', key, name, value })
    },
    transport: (id, action, value) => ask<void>({ type: 'transport', id, action, value }),
    release,
    sendMidi,
    resume: () => ask<void>({ type: 'resume' }),
    dispose: () => dispose(),
  }
}
export * from './policy.ts'

/**
 * What the document asks of other hosts that the policy (and `once`) does not allow: one request for
 * each place that a line would be added for, with the first URL that asked for it.
 */
export function unknownRequests(
  document: string,
  policy: PolicyLine[] = DEFAULT_LINES,
  once: PolicyLine[] = [],
): HostRequest[] {
  const all = [...policy, ...once]
  const seen = new Set<string>()
  return splitFiles(stripMeta(document))
    .flatMap((section) => requestsOf(section.source))
    .filter((r) => !allows(all, r.url, r.role))
    .filter((r) => {
      const key = `${r.role === 'media' ? 'media ' : ''}${lineFor(r.url)}`
      return !seen.has(key) && seen.add(key)
    })
}
export type { HostRequest } from '@wada-wada/trace'
