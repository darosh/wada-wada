// oxlint-disable-next-line typescript/triple-slash-reference -- an import would load it
/// <reference path="./virtual.d.ts" />
// Runs user code in an iframe and reports the audio graph.
import {
  buildGraph,
  instrumentsOf,
  withEvents,
  stripMeta,
  type Graph,
  type Instrument,
  type NodeLive,
  type Primitive,
  type Report,
  type ScopeData,
  type SourceSite,
} from '@wada-wada/graph'
import { argumentsFor, type Note } from '@wada-wada/runtime/roles'
import { splitFiles, trace, type SourceNumber } from '@wada-wada/trace'
import { frame } from './frame.ts'
import { libraries } from './libraries.ts'
import type { ClipLive, FrameLive, FrameState, FrameStatus, Request } from './protocol.ts'

export type { ClipLive, Note }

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
}

export const scopeId = ({ node, output }: ScopeTarget) => `${node}|${output}`

export interface Live extends FrameStatus {
  /** By node id. */
  nodes: Record<string, NodeLive>
  /** By `scopeId`. */
  scopes: Record<string, ScopeData>
  /** Patterns made with `@wada-wada/runtime` that can be started and stopped. */
  clips: ClipLive[]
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
  /**
   * Changes a parameter of what is playing, without changing the document. Only
   * the newest instance of the node gets it.
   */
  setParam(node: string, param: string, value: number): Promise<void>
  /**
   * Moves the contexts of the code to the output device of this name, `''` being the
   * default one. Returns why it cannot, if so.
   */
  setSink(device: string): Promise<string | undefined>
  /**
   * Takes over an edited document without running it again: after changed numbers
   * or metadata block. Numbers inside functions are read by the running code from
   * then on. Returns `undefined` when the edit needs a new run. Works after
   * `dispose` too.
   */
  update(document: string): Update | undefined
  /**
   * Gives the running code another value for the number at this place of the
   * document, without changing the document. Only does something inside functions.
   */
  preview(start: number, value: number): Promise<void>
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
  /** Lets go of the voice of a played note. */
  release(voice: number): Promise<void>
  /** Starts audio. Call it from a click or key press. */
  resume(): Promise<void>
  dispose(): void
}

export interface SandboxOptions {
  /** How long to wait for an answer before giving up, in ms. */
  timeout?: number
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
}

/** What user code imports to get patterns and clocks, see `packages/runtime`. */
const RUNTIME = '@wada-wada/runtime'

// Libraries may be imported from these CDNs, and no other host is allowed. User code
// can still send data to them in a URL. See doc/concept/architecture.md.
// Libraries such as Tone.js `fetch` their own blob URLs to load worklets.
const LIBRARIES = 'https://cdnjs.cloudflare.com/ajax/libs/ https://cdn.jsdelivr.net/npm/'
// Samples may be fetched, or played by an <audio> element, from this path of freesound's CDN (it sends CORS headers).
const SAMPLES = 'https://cdn.freesound.org/previews/'
const CSP = `default-src 'none'; connect-src blob: ${SAMPLES}; media-src ${SAMPLES}; script-src 'unsafe-inline' blob: ${LIBRARIES} 'wasm-unsafe-eval'`

// `import()` is written as text, because bundlers rewrite it in real code.
const text = (fn: unknown) => String(fn).replaceAll('</script', '<\\/script')
const page = () => `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}">
<script>(${text(frame)})((url) => import(url), ${text(libraries)})</script>`

/** The code of a document traced, with what is known of it before it runs. */
function prepare(document: string) {
  let code = ''
  let sites: SourceSite[] = []
  let numbers: SourceNumber[] = []
  let makes: number[] = []
  let connects: number[] = []
  /** index.js with its numbers blanked out. */
  let shape = ''
  const files: Record<string, string> = {}
  for (const section of splitFiles(stripMeta(document))) {
    if (section.file !== 'index.js') {
      files[section.file] = section.source.trimEnd()
      continue
    }
    ;({ code, sites, numbers, makes, connects } = trace(section))
    let at = 0
    for (const { start, end } of numbers) {
      shape += `${section.source.slice(at, start - section.offset)}#`
      at = end - section.offset
    }
    shape = (shape + section.source.slice(at)).trimEnd()
  }
  return {
    code,
    sites,
    numbers,
    makes,
    connects,
    // what comes from a URL can make nodes of its own
    foreign: /\b(from|import)\s*\(?\s*['"`]https?:/.test(document),
    shape,
    files,
    document,
    instruments: instrumentsOf(document),
  }
}

/**
 * One sandbox is one run of one document, in a fresh iframe added to the page.
 * Throws a SyntaxError right away when the code can't be parsed.
 */
export function createSandbox(
  document_: string,
  { timeout = 5000, libraryTweaks = true, warmup = false, sink }: SandboxOptions = {},
): Sandbox {
  let current = prepare(document_)
  let { code } = current
  // runs after the imports, before anything else. No newline: line numbers stay.
  code = `__w.start();${code}`

  const iframe = document.createElement('iframe')
  // A browser lets only a page of a real origin use an output device, so a sandbox
  // with a device shares the origin of the app. Without one it has none of its own.
  iframe.setAttribute('sandbox', sink ? 'allow-scripts allow-same-origin' : 'allow-scripts')
  iframe.allow = 'autoplay; speaker-selection'
  // Invisible, but still rendered and on screen: Chrome slows the timers of a
  // hidden or scrolled away cross-origin iframe to about once a second.
  iframe.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none'
  iframe.title = 'wada-wada sandbox'
  iframe.tabIndex = -1
  iframe.srcdoc = page()

  const channel = new MessageChannel()
  const port = channel.port1
  const waiting = new Map<number, { resolve: (value: any) => void; reject: (e: Error) => void }>()
  let nextId = 0
  let disposed: Error | undefined

  const dispose = (reason = new Error('sandbox disposed')) => {
    disposed ??= reason
    for (const { reject } of waiting.values()) reject(disposed)
    waiting.clear()
    port.close()
    iframe.remove()
  }

  const expect = <T>(id: number) =>
    new Promise<T>((resolve, reject) => {
      if (disposed) return reject(disposed)
      // a run that never answers, such as an endless loop, ends the sandbox
      const timer = setTimeout(
        () => dispose(new Error(`no answer from the sandbox in ${timeout} ms`)),
        timeout,
      )
      waiting.set(id, {
        resolve: (value) => (clearTimeout(timer), resolve(value)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      })
    })

  port.addEventListener('message', ({ data }) => {
    waiting.get(data.id)?.resolve(data.value)
    waiting.delete(data.id)
  })
  port.start()

  const ready = expect<void>(0)
  ready.catch(() => {}) // reported by whoever asks next
  iframe.addEventListener(
    'load',
    () => iframe.contentWindow!.postMessage('port', '*', [channel.port2]),
    { once: true },
  )
  document.body.append(iframe)

  const ask = async <T>(request: Request) => {
    await ready
    const id = ++nextId
    const answer = expect<T>(id)
    if (!disposed) port.postMessage({ id, request })
    return answer
  }

  let graph: Graph = { nodes: [], edges: [] }
  let report: Report = { contexts: [], nodes: [], edges: [] }
  const toSnapshot = ({ report: next, ...rest }: FrameState): Snapshot => {
    report = next
    graph = withEvents(buildGraph(report, current.sites), current.document)
    return { graph, ...rest }
  }

  const live = async (targets: ScopeTarget[] = []): Promise<Live> => {
    const known = targets.flatMap((target) => {
      const key = graph.nodes.find((n) => n.id === target.node)?.key
      return key ? { target, key, output: target.output, stereo: target.stereo } : []
    })
    const answer = await ask<FrameLive>({
      type: 'live',
      scopes: known.map(({ key, output, stereo }) => ({ key, output, stereo })),
    })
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
    return { ...answer, nodes, scopes }
  }

  const change = (values: [number, number][]) => ask<number[]>({ type: 'numbers', values })

  // sites and numbers are known by index, so all but the numbers must be as it was
  const update = (document: string): Update | undefined => {
    let next: ReturnType<typeof prepare>
    try {
      next = prepare(document)
    } catch {
      return undefined
    }
    const same =
      next.shape === current.shape && JSON.stringify(next.files) === JSON.stringify(current.files)
    if (!same) return undefined
    const differing = next.numbers.flatMap((n, id) =>
      n.value === current.numbers[id]!.value ? [] : { id, ...n },
    )
    current = next
    graph = withEvents(buildGraph(report, current.sites), current.document)
    const live = differing.filter((n) => n.live)
    const heard = !live.length
      ? Promise.resolve(true)
      : change(live.map((n) => [n.id, n.value])).then(
          (once) => !once.length,
          () => true, // stopped: the next run reads them
        )
    return { graph, heard: heard.then((all) => all && live.length === differing.length) }
  }

  const run = async () => {
    const { files } = current
    // only code that imports it pays for sending it
    const runtime = code.includes(RUNTIME)
      ? (await import('virtual:wada-runtime')).default
      : undefined
    // what an instrument makes is a voice, also when setup plays it: as in a warm-up
    const names = new Set(current.instruments.map((i) => i.name))
    const instrumentSites = current.sites.flatMap((s, i) => (s.fn && names.has(s.fn) ? i : []))
    return toSnapshot(
      await ask<FrameState>({
        type: 'run',
        code,
        files,
        libraryTweaks,
        runtime,
        warmup,
        instrumentSites,
        sink: sink ?? '',
      }),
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

  /** What the code can make, held against what it has made. */
  const progress = () => {
    const { makes, connects, foreign } = current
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
    // nothing to hold it against: no node-making place that we can tell
    const expected = foreign || !makes.length ? undefined : makes.length + connects.length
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
    setSink: async (device) => {
      const why = await ask<string | undefined>({ type: 'sink', device })
      if (!why) sink = device
      return why
    },
    update,
    preview: async (start, value) => {
      const id = current.numbers.findIndex((n) => n.start === start && n.live)
      if (id >= 0) await change([[id, value]])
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
    release,
    resume: () => ask<void>({ type: 'resume' }),
    dispose: () => dispose(),
  }
}
