/* oxlint-disable unicorn/consistent-function-scoping -- `frame` is sent to the iframe as text, so its helpers have to stay inside it */
/* oxlint-disable eslint/max-lines -- `frame` is sent to the iframe as one function of text, so it cannot be split into modules */
// Runs inside the sandbox iframe, before any user code. It is sent there as
// source text, so the function must not use anything declared outside of it
// (types are fine).
// Native methods are taken off their prototypes on purpose, and called with `this`.
/* oxlint-disable typescript/unbound-method */
import type {
  Mix,
  mixOf,
  NodeLive,
  Primitive,
  Report,
  ReportEdge,
  ReportNode,
  ScopeData,
} from '@wada-wada/graph'
import type { readings } from './frame-readings.ts'
import type { taps } from './frame-taps.ts'
import type { Host, libraries } from './libraries.ts'
import type {
  ClipLive,
  ClipNote,
  FrameLive,
  FrameState,
  FrameStatus,
  Request,
  ScopeRequest,
} from './protocol.ts'

export function frame(
  load: (url: string) => Promise<unknown>,
  createLibraries: typeof libraries,
  routes: typeof mixOf,
  makeReadings: typeof readings,
  makeTaps: typeof taps,
): void {
  const global = window as any
  // how the frame hides media elements from a warm-up, and shows them again
  const nativePlay = HTMLMediaElement.prototype.play
  // for the loudness meter, which is no part of the graph. A page that is not secure has none
  const NativeWorkletNode = window.AudioWorkletNode
  const nativeStart = AudioScheduledSourceNode.prototype.start
  /** What the run started and would go on without it, for `reset`. */
  const timers = new Set<number>()
  const playing = new Set<HTMLMediaElement>()
  const RUNTIME_IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(['"`])@wada-wada\/runtime\2/g
  // set by the run, which comes before any user code
  let warmup = false
  // before anything is patched: how a context really is, and how to hold it
  const nativeState = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state')!.get!
  const nativeSuspend = AudioContext.prototype.suspend
  const nativeResume = AudioContext.prototype.resume
  const nativeClose = AudioContext.prototype.close
  // `around` is set for a call that makes a node, `made` counts the nodes made
  // during one call, by node key
  interface Frame {
    id: number
    around?: number
    made?: Map<string, number>
  }
  const stack: Frame[] = []
  // sites that have run, to tell when all of the code that connects has
  const reached = new Set<number>()
  // functions declared with `@instrument`, and the voices they returned that are held
  const instruments = new Map<string, (...args: unknown[]) => unknown>()
  const voices = new Map<number, { release(time: number): unknown }>()
  let nextVoice = 0
  // clips that the runtime library made, by id
  interface ClipLike {
    name: string
    state: ClipLive['state']
    clock?: { running: boolean; cycle: number; cps: number; lookahead: number }
    start(): void
    stop(): void
  }
  const clips = new Map<number, ClipLike>()
  let lastClip = 0
  const wasStopped = new Set<string>()
  const clipSites = new WeakMap<ClipLike, number>()
  // of the runtime module, when the run has one: what is added imports the same
  let runtimeUrl = ''
  // the notes that clips made, until the app asks for them
  const clipNotes: ClipNote[] = []
  // what tagged `console.info` calls said last, by id
  const said: Record<string, string> = {}
  /** One argument of `console.info` as text: a string as it is, an object as JSON, and never an error. */
  const formatted = (value: unknown): string => {
    if (typeof value === 'string') return value
    if (typeof value !== 'object' || value === null) return String(value)
    try {
      const seen = new WeakSet<object>()
      return (
        JSON.stringify(value, (_, inner) => {
          if (typeof inner === 'bigint') return String(inner)
          if (typeof inner !== 'object' || inner === null) return inner
          if (seen.has(inner)) return '[Circular]'
          seen.add(inner)
          return inner
        }) ?? Object.prototype.toString.call(value)
      )
    } catch {
      return Object.prototype.toString.call(value)
    }
  }
  const MAX_NOTES = 4000 // nobody asks while the app is hidden, say
  const MAX_COPIES = 16 // a long loop must not flood the graph
  const MAX_VIA = 6 // calls that tell two paths apart, nearest first
  const topLevel: Pick<Frame, 'made'> = {}
  // sites in the code of an instrument, which makes voices wherever it is called from
  let instrumentSites = new Set<number>()
  // while the file runs for the first time, outside of timers
  let loading = false
  let inTimer = 0
  let library: ReturnType<typeof libraries> | undefined
  // a library we don't understand may cost its names, but must not stop the run
  const adapt = (use: (known: ReturnType<typeof libraries>) => void) => {
    try {
      if (library) use(library)
    } catch (error) {
      library = undefined
      fail(error)
    }
  }
  // numbers changed while playing, and how often each has been read, by id
  const changed: number[] = []
  const reads: number[] = []
  // what the top level of the code declares, for code that is added to it while it plays
  const scope: Record<string, unknown> = {}
  // the setters of the slider variables, by name: the declaration and each module that reads it
  const variables = new Map<string, ((value: number) => void)[]>()
  // the params of a node of a class of the document, as its constructor left them
  const asMade = new WeakMap<AudioNode, Map<string, number>>()
  function remember(made: unknown) {
    // the classes of the browser have a tag of their own, those of a document don't
    // the first time: a later call may return the node too, as `connect` does, when it is changed
    if (!(made instanceof AudioNode) || asMade.has(made)) return
    if (Object.hasOwn(Object.getPrototypeOf(made), Symbol.toStringTag)) return
    const values = new Map<string, number>()
    for (const key in made) {
      const param = (made as unknown as Record<string, unknown>)[key]
      if (param instanceof AudioParam) values.set(key, param.value)
    }
    asMade.set(made, values)
  }

  // what a property was before it was first assigned
  const firsts = new WeakMap<AudioNode, Map<string, unknown>>()
  function keepFirst(node: AudioNode, prop: string) {
    const kept = firsts.get(node) ?? new Map<string, unknown>()
    firsts.set(node, kept)
    if (!kept.has(prop)) kept.set(prop, (node as unknown as Record<string, unknown>)[prop])
  }

  // before it is patched
  const nativeValue = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value')!.set!

  global.__w = {
    // an option that a declaration has now, given to the node that its old one made
    assign: (node: AudioNode, key: string, value: unknown) => {
      const param = (node as unknown as Record<string, unknown>)[key]
      // by the browser's own setters: this is no line of the code that sets it
      try {
        if (param instanceof AudioParam) nativeValue.call(param, value)
        else
          settersOf(node)
            .find(([name]) => name === key)?.[1]
            .call(node, value)
      } catch (error) {
        fail(error)
      }
      // as if constructed with it: a line that sets it later is taken back to this
      firsts.get(node)?.delete(key)
    },
    unassign: (node: AudioNode, key: string) => {
      const param = (node as unknown as Record<string, AudioParam>)[key]!
      nativeValue.call(param, param.defaultValue)
    },
    setBack: (node: AudioNode, key: string) => {
      const first = firsts.get(node)
      if (first?.has(key)) {
        ;(node as unknown as Record<string, unknown>)[key] = first.get(key)
        return
      }
      const value = asMade.get(node)?.get(key)
      const param = (node as unknown as Record<string, AudioParam>)[key]
      if (value !== undefined) param!.value = value
    },
    // ends a node of a class of the document, with all that the class made
    unmake: (made: AudioNode) => {
      const root = rootOf.get(made)
      if (root === undefined) return
      for (const ref of madeBy.get(root) ?? []) {
        const node = ref.deref() as (AudioNode & { stop?: () => void }) | undefined
        if (!node) continue
        try {
          node.stop?.()
        } catch {
          // never started
        }
        // all of it, also when the class has a `disconnect` of its own
        ;(AudioNode.prototype.disconnect as () => void).call(node)
      }
      madeBy.delete(root)
    },
    scope: (names: Record<string, unknown>) => void Object.assign(scope, names),
    scopeNow: () => scope,
    variable: (name: string, set: (value: number) => void) => {
      const setters = variables.get(name)
      if (setters) setters.push(set)
      else variables.set(name, [set])
    },
    n: (id: number, value: number) => {
      reads[id] = (reads[id] ?? 0) + 1
      return changed[id] ?? value
    },
    instrument: (name: string, fn: unknown, roles: unknown, gate: unknown) => {
      if (typeof fn !== 'function') return
      instruments.set(name, fn as (...args: unknown[]) => unknown)
      // what the runtime reads, see `TAG` in `@wada-wada/runtime/roles`
      Object.defineProperty(fn, Symbol.for('wada.instrument'), { value: { roles, gate } })
    },
    /** A tagged `console.info`: remembers its text, and gives its arguments back to print. */
    say: (id: string, args: unknown[]) => {
      said[id] = args.map(formatted).join(' ')
      return args
    },
    // an instrument whose declaration is gone
    uninstrument: (name: string) => void instruments.delete(name),
    clip: (clip: ClipLike) => {
      clips.set(++lastClip, clip)
      if (loading && !inTimer && stack[0]) clipSites.set(clip, stack[0].id)
    },
    // a clip whose line is gone
    unclip: (made: ClipLike & { clock?: { _forget: (clip: unknown) => void } }, name: string) => {
      if (made.state === 'stopped' || made.state === 'stopping') wasStopped.add(name)
      else wasStopped.delete(name)
      for (const [id, clip] of clips) if (clip === made) clips.delete(id)
      made.clock?._forget(made)
    },
    // the one that is made in its place starts by itself: not one that was stopped
    restop: (name: string, made: ClipLike) => {
      if (wasStopped.delete(name)) made.stop()
    },
    // `wamParam` of the library: a node that makes a parameter of a module of an AudioParam
    wamParam: (source: AudioNode, meter: AudioNode, target: AudioNode, id: string) => {
      bridges.push({ source, meter, target: new WeakRef(target), id })
      version++
    },
    note: (
      clip: ClipLike & { clock?: { context: { currentTime: number } } },
      {
        note,
        time,
        length,
        instrument,
      }: { note: number; time: number; length: number; instrument?: unknown },
    ) => {
      const id = [...clips].find(([, c]) => c === clip)?.[0]
      const context = clip.clock?.context
      if (id === undefined || !context) return
      if (clipNotes.length >= MAX_NOTES) clipNotes.shift()
      const at = performance.timeOrigin + performance.now() + (time - context.currentTime) * 1000
      const name = [...instruments].find(([, fn]) => fn === instrument)?.[0]
      clipNotes.push({ clip: id, note, at, length: length * 1000, instrument: name })
    },
    start: () => adapt((l) => l.prepare()),
    enter: (id: number, around?: number) => {
      reached.add(id)
      adapt((l) => l.prepare())
      return stack.push({ id, around }) - 1
    },
    exit: (depth: number, value: unknown) => {
      adapt((l) => l.result(value, stack[depth]?.id))
      keepSite(stack[depth], value)
      if (!depth) remember(value)
      stack.length = depth
      return value
    },
  }
  /**
   * A call that makes a node and answers with a promise, such as `createInstance` of a module: the
   * node is made when the call has long returned, and the line of the call is where it is from.
   */
  const waiting: number[] = []
  const keepSite = (frame: Frame | undefined, value: unknown) => {
    const then = (value as PromiseLike<unknown> | undefined)?.then
    if (frame?.around === undefined || typeof then !== 'function') return
    waiting.push(frame.id)
    const done = () => {
      const at = waiting.indexOf(frame.id)
      if (at >= 0) waiting.splice(at, 1)
    }
    then.call(value, done, done)
  }
  const site = (): number | undefined => stack[stack.length - 1]?.id ?? waiting.at(-1)
  let version = 0
  const addSite = (list: number[]) => {
    const id = site()
    if (id === undefined || list.includes(id)) return
    list.push(id)
    version++
  }
  const later = window.setTimeout.bind(window) // before timers are patched
  const every = window.setInterval.bind(window)

  // never holds a node or param strongly
  interface Instance {
    id: number
    node: ReportNode
    outs: Out[]
    /** The edge of each of `outs`, as it is when the node is collected. It holds no gate. */
    tally: { node: ReportNode; edges: string[] }
  }
  interface Out {
    key: string
    to: number | string
    param?: string
    output: number
    input: number
    /** The gain that the connection goes through, for mute and solo. */
    gate?: GainNode
    /** What the gate was last set to. */
    level?: number
    /** The node that it goes out of, and the key of that node: bypass cuts it off. */
    source?: WeakRef<AudioNode>
    from?: string
    /** The id of the instance that it goes out of. */
    owner?: number
    /** The node is bypassed: it is not connected to the gate, which gets what goes in. */
    cut?: boolean
    /** How `gated` knows it without holding it: a gate that nothing else holds is let go of. */
    ref?: WeakRef<Out>
  }
  const nodes = new Map<string, ReportNode>()
  const edges = new Map<string, ReportEdge>()
  const instances = new WeakMap<AudioNode, Instance>()
  /** What `wamParam` made: the node to connect to, one that reads it, and the parameter it is for. */
  const bridges: {
    source: AudioNode
    meter: AudioNode
    target: WeakRef<AudioNode>
    id: string
  }[] = []
  const paramOwner = new WeakMap<AudioParam, { instance: Instance; name: string }>()
  // a retired context keeps its place, because destinations are known by index
  const contexts: {
    context: AudioContext
    tap: AnalyserNode
    site?: number
    retired?: boolean
    /** When it was made, in ms. */
    made: number
    /** It has run: the browser let it start. */
    started?: boolean
    /** The code suspended it, so its silence is wanted. */
    held?: boolean
    /** How far the audio clock was behind real time when it was first seen running. */
    base?: number
    /** The same at the last look. */
    last?: number
    /** What the clock lost between looks, how far it was behind, and when. */
    stops: { at: number; ms: number; lag: number }[]
  }[] = []
  const homes = new Map<string, BaseAudioContext>() // by node key
  /** Offline rendering and retired contexts are not part of what plays. */
  const heard = (context: BaseAudioContext) =>
    contexts.some((c) => c.context === context && !c.retired)
  const errors: string[] = []
  const refused: { url: string; directive: string }[] = []
  let nextId = 0

  // Measuring. A tap is an analyser on a node output, made and connected with the
  // native methods, so it is no part of the graph. A connected tap can keep a
  // voice in memory, so voices are only tapped while a scope is open.
  const nativeConnect = AudioNode.prototype.connect as (...args: unknown[]) => unknown
  const nativeDisconnect = AudioNode.prototype.disconnect as (...args: unknown[]) => void
  interface Tap {
    key: string
    output: number
    analyser?: AnalyserNode
    /** Instances connected to it. */
    inputs: Set<WeakRef<AudioNode>>
  }
  const latest = new Map<string, WeakRef<AudioNode>>()
  /**
   * The newest node of a class of the code, by node key. Its `connect` goes to a node inside
   * it, so nothing in the graph of the browser holds it, and nor may the code: let go, it would
   * be collected and its parameters would be gone. One for each key, so it is no leak.
   */
  const kept = new Map<string, AudioNode>()
  const meters = new Map<string, Tap>() // by node key
  const scopes = new Map<string, Tap>() // by "key|output"
  /**
   * Beside each analyser of the code, by node key: reading the code's own would move on
   * its smoothing. As with meters, only of one with a single instance.
   */
  const ears = new Map<string, Tap>()
  /**
   * What reaches a param by connections, which its `value` leaves out: an analyser behind each
   * gate that goes into it. As short as an analyser can be, since only the last sample is read.
   * Not for voices, which are many and short: they show the value they were set to.
   */
  interface ParamTap {
    analyser: AnalyserNode
    gates: Set<GainNode>
  }
  const paramTaps = new WeakMap<AudioParam, ParamTap>()
  /** To count them, and to let them go with the param. */
  const paramTapRefs = new Set<WeakRef<AnalyserNode>>()
  const PARAM_TAP_SAMPLES = 32
  const tapParam = (gate: GainNode, param: AudioParam) => {
    let tap = paramTaps.get(param)
    if (!tap) {
      const analyser = createAnalyser.call(gate.context)
      analyser.fftSize = PARAM_TAP_SAMPLES
      tap = { analyser, gates: new Set() }
      paramTaps.set(param, tap)
      paramTapRefs.add(new WeakRef(analyser))
    }
    nativeConnect.call(gate, tap.analyser)
    tap.gates.add(gate)
    tapOfGate.set(gate, tap)
  }
  const tapOfGate = new WeakMap<GainNode, ParamTap>()
  /** The gate is taken off its param, which takes its connection to the analyser with it. */
  const untapParam = (gate: GainNode) => tapOfGate.get(gate)?.gates.delete(gate)

  const attach = (tap: Tap, audioNode: AudioNode) => {
    tap.analyser ??= createAnalyser.call(audioNode.context)
    try {
      nativeConnect.call(audioNode, tap.analyser, tap.output)
    } catch {
      return // no such output, or another context
    }
    const ref = new WeakRef(audioNode)
    tap.inputs.add(ref)
    if (audioNode instanceof AudioScheduledSourceNode)
      audioNode.addEventListener('ended', () => detach(tap, ref))
  }
  const detach = (tap: Tap, ref: WeakRef<AudioNode>) => {
    const audioNode = ref.deref()
    tap.inputs.delete(ref)
    if (!audioNode) return
    try {
      nativeDisconnect.call(audioNode, tap.analyser, tap.output)
    } catch {
      // the code already disconnected it
    }
  }
  const close = (tap: Tap) => {
    for (const ref of tap.inputs) detach(tap, ref)
  }

  /** Whether a node is made by a class that the code wrote, as `class Tremolo extends GainNode`. */
  const isClassOfCode = (audioNode: AudioNode) =>
    !Function.prototype.toString.call(audioNode.constructor).includes('[native code]')

  /** A new instance: voices lose their meter, open scopes follow the newest one. */
  const follow = (key: string, audioNode: AudioNode, created: number) => {
    latest.set(key, new WeakRef(audioNode))
    if (isClassOfCode(audioNode)) kept.set(key, audioNode)
    else kept.delete(key)
    const meter = meters.get(key)
    if (meter) {
      close(meter)
      meters.delete(key)
    } else if (created === 1) {
      const tap: Tap = { key, output: 0, inputs: new Set() }
      meters.set(key, tap)
      attach(tap, audioNode)
    }
    const ear = ears.get(key)
    if (ear) {
      close(ear)
      ears.delete(key)
    } else if (created === 1 && audioNode instanceof AnalyserNode) {
      const tap: Tap = { key, output: 0, inputs: new Set() }
      ears.set(key, tap)
      attach(tap, audioNode)
    }
    for (const scope of scopes.values()) {
      if (scope.key !== key) continue
      const previous = [...scope.inputs]
      // after the tail of the previous voice
      later(() => {
        for (const ref of previous) detach(scope, ref)
      }, 4000)
      attach(scope, audioNode)
    }
  }

  const drop = (out: Instance['outs'][number]) => {
    const edge = edges.get(out.key)
    if (edge) edge.live--
  }
  // what it holds is held until the node is collected: so no gate may be in it, a gate that
  // is held stays in the graph of the browser, and the audio thread has more to do with each
  const collected = new FinalizationRegistry<Instance['tally']>((tally) => {
    if (nodes.get(tally.node.key) !== tally.node) return
    tally.node.collected++
    for (const key of tally.edges) {
      const edge = edges.get(key)
      if (edge) edge.live--
    }
  })

  /** What a Web Audio Module says of its parameters: they are not AudioParams. */
  interface WamState {
    info: Record<
      string,
      {
        min: number
        max: number
        default: number
        type: 'float' | 'int' | 'boolean' | 'choice'
        choices?: string[]
        units?: string
      }
    >
    values: Record<string, number>
  }
  const wams = new WeakMap<AudioNode, WamState>()
  const wamTimers = new Set<number>()
  const isWam = (audioNode: any) =>
    ['getParameterInfo', 'getParameterValues', 'setParameterValues'].every(
      (name) => typeof audioNode[name] === 'function',
    )
  /**
   * The parameters of a module, which are asked of its node: the first time that it is looked at,
   * for what they are, and then for their values, ten times a second. A node that does not answer
   * in two seconds has none.
   */
  const wamOf = (audioNode: AudioNode) => {
    if (!isWam(audioNode)) return undefined
    const known = wams.get(audioNode)
    if (known) return known
    const found: WamState = { info: {}, values: {} }
    wams.set(audioNode, found)
    const node = audioNode as any
    const silence = new Promise<undefined>((resolve) => later(() => resolve(undefined), 2000))
    Promise.race([node.getParameterInfo(), silence])
      .then((infos: Record<string, any> | undefined) => {
        // not answered yet, as the module is still starting: it is asked again a moment later
        if (!infos || !Object.keys(infos).length) {
          later(() => wams.delete(audioNode), 1000)
          return
        }
        const report = instances.get(audioNode)?.node
        for (const [id, i] of Object.entries(infos)) {
          const type = ['int', 'boolean', 'choice'].includes(i.type) ? i.type : 'float'
          found.info[id] = {
            min: i.minValue,
            max: i.maxValue,
            default: i.defaultValue,
            type,
            ...(type === 'choice' && Array.isArray(i.choices)
              ? { choices: i.choices.map(String) }
              : {}),
            ...(typeof i.units === 'string' && i.units ? { units: i.units } : {}),
          }
          // the node of the graph has them too, as it has those of a worklet
          if (report) report.params[id] ??= { calls: {}, sites: [] }
        }
        version++
        const timer = every(() => {
          if (audioNode.context.state === 'closed') {
            clearInterval(timer)
            wamTimers.delete(timer)
            return
          }
          node
            .getParameterValues(false)
            .then((values: Record<string, any>) => {
              for (const [id, v] of Object.entries(values)) found.values[id] = v.value
            })
            .catch(() => {})
        }, 100)
        wamTimers.add(timer)
      })
      .catch(() => {})
    return found
  }
  /** Sets a parameter of a module, held to its range. False when the node has no such parameter. */
  const setWam = (audioNode: AudioNode, id: string, value: number) => {
    const wam = wamOf(audioNode)
    const info = wam?.info[id]
    if (!wam || !info) return false
    // whole numbers for what is counted, on and off, and a choice
    const whole = info.type === 'float' ? value : Math.round(value)
    const held = Math.min(info.max, Math.max(info.min, whole))
    wam.values[id] = held
    const done = (audioNode as any).setParameterValues({
      [id]: { id, value: held, normalized: false },
    })
    Promise.resolve(done).catch(() => {})
    return true
  }
  /** The GUI of a module that is open: it is made in this realm, where its node is. */
  let shown:
    | { key: string; module: any; gui: HTMLElement; box: HTMLElement; watch: ResizeObserver }
    | undefined
  let guiSize: FrameStatus['gui']
  const closeGui = () => {
    if (!shown) return
    const { module, gui, box, watch } = shown
    shown = guiSize = undefined
    watch.disconnect()
    try {
      module.destroyGui?.(gui)
    } catch (error) {
      fail(error)
    }
    box.remove()
  }
  /** The state of a module, which its node gives: plain data, as it is written in the code. */
  const stateOf = async (key: string) => {
    const audioNode = latest.get(key)?.deref() as any
    if (!isWam(audioNode) || typeof audioNode.getState !== 'function') return undefined
    const silence = new Promise<undefined>((resolve) => later(() => resolve(undefined), 2000))
    try {
      const state = await Promise.race([audioNode.getState(), silence])
      return state === undefined ? undefined : JSON.parse(JSON.stringify(state))
    } catch {
      return undefined
    }
  }
  // what is answered when there is nothing to show; the same as NO_GUI of the index
  const NO_GUI = 'no gui'
  const openGui = async (key: string) => {
    const audioNode = latest.get(key)?.deref() as any
    const module = audioNode?.module
    if (shown?.key === key) return
    closeGui()
    if (typeof module?.createGui !== 'function') return NO_GUI
    const silence = new Promise<never>((_, reject) =>
      later(() => reject(new Error('the module did not make its GUI in 3 seconds')), 3000),
    )
    let gui: unknown
    try {
      gui = await Promise.race([module.createGui(), silence])
    } catch (error) {
      return String((error as Error)?.message ?? error)
    }
    // a module may have the method and no GUI: it gives nothing, which is no element to show
    if (!(gui instanceof Node)) return NO_GUI
    // dark, as the page is: the controls of a GUI that sets no colours, and its scrollbars, are not white
    document.documentElement.style.colorScheme = 'dark'
    document.body.style.cssText = 'margin:0;background:transparent;overflow:auto'
    const box = document.createElement('div')
    box.dataset.gui = key
    // a block, as the room that a line leaves under an inline box makes the page taller, and scrolls
    box.style.cssText = 'display:block;width:max-content'
    box.append(gui)
    document.body.append(box)
    const measure = () => {
      const { width, height } = box.getBoundingClientRect()
      guiSize = { key, width: Math.ceil(width), height: Math.ceil(height) }
    }
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    shown = { key, module, gui: gui as HTMLElement, box, watch }
    measure()
  }
  const wamParamsOf = (audioNode: AudioNode): NodeLive['params'] => {
    const wam = wamOf(audioNode)
    return Object.fromEntries(
      Object.entries(wam?.info ?? {}).map(([id, i]) => [
        id,
        {
          value: wam!.values[id] ?? i.default,
          default: i.default,
          min: i.min,
          max: i.max,
          type: i.type,
          ...(i.choices ? { choices: i.choices } : {}),
          ...(i.units ? { units: i.units } : {}),
        },
      ]),
    )
  }

  const paramsOf = (audioNode: AudioNode) => {
    const found: [string, AudioParam][] = []
    for (const name in audioNode) {
      const value = (audioNode as any)[name]
      if (value instanceof AudioParam) found.push([name, value])
    }
    for (const [name, param] of (audioNode as any).parameters ?? []) found.push([name, param])
    return found
  }

  /**
   * Setup code making several nodes with one line, as for a filter bank, gets a
   * node for each. Later ones are voices, which share one.
   */
  const copy = (key: string) => {
    const top = stack[stack.length - 1]
    if (!loading || inTimer || top?.around === undefined) return ''
    const call = stack[stack.length - 2 - top.around] ?? topLevel
    const made = (call.made ??= new Map())
    const n = (made.get(key) ?? 0) + 1
    made.set(key, n)
    return n === 1 ? '' : `@${Math.min(n, MAX_COPIES)}`
  }

  /**
   * The calls that led to the function making a node, while the file loads. The same
   * function called from two places in setup is two things, as an LFO in each effect.
   * Nothing for what is made later, in timers or on a key: voices of one thing.
   */
  const callsOf = (): number[] | undefined => {
    const top = stack[stack.length - 1]
    if (top?.around === undefined) return undefined
    return stack
      .slice(0, stack.length - 1 - top.around)
      .slice(-MAX_VIA)
      .map((frame) => frame.id)
  }
  const via = (): number[] | undefined =>
    !loading || inTimer || stack.some((frame) => instrumentSites.has(frame.id))
      ? undefined
      : callsOf()
  // by the key without calls: the node that voices use, and the first that setup made
  const voiced = new Map<string, string>()
  const firstCalled = new Map<string, string>()

  /**
   * The key of a node made by code, and the calls that told it apart: setup code gets a
   * node for each way in, and what is made later is a voice, which takes the node that setup
   * made first, or that the voices made before.
   */
  function keyOf(base: string) {
    const calls = via()
    const known = voiced.get(base)
    if (!calls) {
      const key = known ?? firstCalled.get(base) ?? base
      voiced.set(base, key)
      return { key, calls, voice: true }
    }
    if (known) return { key: known, calls: undefined, voice: false }
    let key = calls.length ? `${base}^${calls.join('.')}` : base
    key += copy(key)
    if (calls.length && !firstCalled.has(base)) firstCalled.set(base, key)
    return { key, calls, voice: false }
  }

  // the nodes that setup made, by the site of the top level that was running
  const madeBy = new Map<number, WeakRef<AudioNode>[]>()
  const rootOf = new WeakMap<AudioNode, number>()

  function ownedByCall(audioNode: AudioNode) {
    const root = loading && !inTimer ? stack[0]?.id : undefined
    if (root === undefined) return
    rootOf.set(audioNode, root)
    const list = madeBy.get(root) ?? []
    madeBy.set(root, list)
    list.push(new WeakRef(audioNode))
  }

  /**
   * The names of the classes of a node, its own first, down to the first class of the browser:
   * what a class of the code extends, as a field to spread. Nothing for a browser class itself.
   */
  const classChain = (audioNode: AudioNode) => {
    const names: string[] = []
    for (
      let made = audioNode.constructor;
      made;
      made = Object.getPrototypeOf(made.prototype)?.constructor
    ) {
      names.push(made.name)
      // by the prototype: the classes that the frame wraps are not the ones that are found here
      if (global[made.name]?.prototype === made.prototype) break
    }
    return names.length > 1 ? { bases: names } : undefined
  }

  /**
   * Where a node is made. For a note of a library object, the object matters and not the line
   * playing it. A module is where it is made: the line of `createInstance`, also when its class
   * is in the code.
   */
  const madeAt = (audioNode: AudioNode, owner?: { site?: number }) =>
    owner ? owner.site : isWam(audioNode) && waiting.length ? waiting.at(-1) : site()

  function register<T extends AudioNode>(audioNode: T): T {
    if (instances.has(audioNode) || !heard(audioNode.context)) return audioNode
    const type = audioNode.constructor.name
    const { path, owner } = library?.creating() ?? {}
    const at = madeAt(audioNode, owner)
    const from = owner ? `of ${at ?? owner.type}` : (at ?? '?')
    const base = path ? `${from}:${type}:${path}` : `${from}:${type}`
    const { key, calls, voice } =
      path || owner ? { key: base, calls: undefined, voice: false } : keyOf(base)
    let node = nodes.get(key)
    if (!node) {
      node = {
        key,
        type,
        ...classChain(audioNode),
        site: at,
        inputs: audioNode.numberOfInputs,
        outputs: audioNode.numberOfOutputs,
        created: 0,
        collected: 0,
        started: 0,
        ended: 0,
        params: {},
        props: {},
      }
      if (key.includes('^')) node.via = calls
      // what a composite is made of does not depend on who called it: kept for voices too
      const nest = callsOf()
      if (nest?.length) node.nest = nest
      if (owner) {
        const name = type.replace(/Node$/, '')
        node.part = { site: at, root: owner.type, steps: [], name }
      }
      nodes.set(key, node)
      homes.set(key, audioNode.context)
      version++
    }
    if (voice) node.voiced = true
    node.created++
    ownedByCall(audioNode)
    const instance: Instance = { id: ++nextId, node, outs: [], tally: { node, edges: [] } }
    instances.set(audioNode, instance)
    collected.register(audioNode, instance.tally)
    for (const [name, param] of paramsOf(audioNode)) paramOwner.set(param, { instance, name })
    follow(key, audioNode, node.created)
    if (audioNode instanceof AudioScheduledSourceNode) {
      const template = node
      audioNode.addEventListener('ended', () => template.ended++)
    }
    return audioNode
  }

  const host: Host = {
    nodeOf: (audioNode) => instances.get(audioNode)?.node,
    changed: () => version++,
    retire(context) {
      const found = contexts.find((c) => c.context === context)
      if (!found || found.retired) return
      found.retired = true
      const gone = new Set([`destination:${contexts.indexOf(found)}`])
      for (const [key, home] of homes) {
        if (home !== context) continue
        gone.add(key)
        for (const map of [nodes, homes, latest, kept, meters, ears]) map.delete(key)
      }
      for (const [key, edge] of edges)
        if (gone.has(edge.from) || gone.has(edge.to)) edges.delete(key)
      version++
    },
  }

  // via descriptors: reading window.localStorage throws in an opaque origin
  const classes = Object.getOwnPropertyNames(window)
    .map((name) => [name, Object.getOwnPropertyDescriptor(window, name)!.value] as const)
    .filter(([, C]) => typeof C === 'function' && C.prototype instanceof AudioNode)

  // node properties, start
  // the native setters of each class, which changes made from the app go through
  const setters = new Map<object, [string, (value: unknown) => void][]>()
  /** What can be assigned to a node: what its class adds first, `AudioNode` last. */
  const settersOf = (audioNode: AudioNode) => {
    const found: [string, (value: unknown) => void][] = []
    for (let p = Object.getPrototypeOf(audioNode); p; p = Object.getPrototypeOf(p))
      found.push(...(setters.get(p) ?? []))
    return found
  }
  for (const proto of [AudioNode.prototype, ...classes.map(([, C]) => C.prototype)]) {
    for (const prop of Object.getOwnPropertyNames(proto)) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, prop)!
      const { set, value } = descriptor
      if (set) {
        if (!prop.startsWith('on')) {
          const own = setters.get(proto) ?? []
          setters.set(proto, own)
          own.push([prop, set])
        }
        Object.defineProperty(proto, prop, {
          ...descriptor,
          set(this: AudioNode, next: unknown) {
            const instance = instances.get(this)
            if (instance) {
              addSite((instance.node.props[prop] ??= []))
              keepFirst(this, prop)
            }
            set.call(this, next)
          },
        })
      } else if (prop === 'start') {
        ;(proto as any).start = function (this: AudioNode, ...args: unknown[]) {
          const result = value.apply(this, args)
          const instance = instances.get(this)
          if (instance) instance.node.started++
          return result
        }
      }
    }
  }

  // constructors
  for (const [name, C] of classes) {
    global[name] = new Proxy(C, {
      construct: (target, args, newTarget) => {
        const made = Reflect.construct(target, args, newTarget)
        // a wave given right away
        const given = (args[1] as OscillatorOptions | undefined)?.periodicWave
        const cycle = given && cycles.get(given)
        if (cycle) played.set(made, cycle)
        if (made instanceof IIRFilterNode)
          keepCoefficients(made, args[1]?.feedforward, args[1]?.feedback)
        return register(made)
      },
    })
  }
  const { createAnalyser, createChannelSplitter, createConstantSource, createGain } =
    BaseAudioContext.prototype
  /**
   * Keeps a context silent while the code takes it for running: its clock counts
   * real seconds, so that the code's own scheduler calls its voices.
   */
  const hush = (context: AudioContext) => {
    void nativeSuspend.call(context)
    const made = performance.now()
    const done = () => Promise.resolve()
    Object.defineProperties(context, {
      currentTime: { get: () => (performance.now() - made) / 1000 },
      state: { get: () => 'running' },
      resume: { value: done },
      suspend: { value: done },
    })
  }
  const NativeContext = window.AudioContext
  /**
   * Contexts started by a tap and suspended, for later runs: some browsers let none
   * start without a tap, but let one go on that a tap once started.
   */
  const pool: AudioContext[] = []
  const POOL = 8
  let filling = 0
  /** The resume under way of a context from the pool: a suspend must not overtake it. */
  const resuming = new WeakMap<AudioContext, Promise<void>>()
  /** Time a context is given to start. A resume that is not allowed never settles. */
  const WAIT = 2000
  /** Call from a tap. Elsewhere it adds one only where the browser needs no tap. */
  const fill = (count: number) => {
    while (pool.length + filling < count) {
      const context = new NativeContext()
      filling++
      const started = nativeResume.call(context)
      void Promise.race([started, new Promise((resolve) => later(resolve, WAIT))]).then(
        async () => {
          filling--
          if (nativeState.call(context) !== 'running') return void nativeClose.call(context)
          await nativeSuspend.call(context)
          pool.push(context)
        },
      )
    }
  }
  /** One from the pool, going on. Only for a context made with no options. */
  const pooled = () => {
    const context = pool.shift()
    if (!context) return undefined
    resuming.set(context, nativeResume.call(context))
    fill(pool.length + 1)
    return context
  }
  /** The name of the output device that the page chose. Not for what the code asks itself. */
  let sink = ''
  /** The contexts have no output device. */
  let silent = false
  /** Not in every browser, nor in the types of the DOM yet. */
  type Sinking = AudioContext & {
    sinkId?: string | { type: 'none' }
    setSinkId?: (id: string | { type: 'none' }) => Promise<void>
  }
  /**
   * The id of the device with this name, as this frame knows it: ids differ by origin.
   * Names show once the origin has the permission for the microphone, which the page asks.
   */
  async function idOf(name: string) {
    if (!name) return ''
    const outputs = async () =>
      (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
    let found = await outputs()
    if (found.some((d) => !d.label)) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      for (const track of stream.getTracks()) track.stop()
      found = await outputs()
    }
    const match = found.find((d) => d.label === name)
    if (!match) throw new Error(`no output device is named "${name}"`)
    return match.deviceId
  }
  const route = async (context: Sinking, name: string) => {
    if (typeof context.setSinkId !== 'function') return 'this browser cannot choose an output'
    try {
      await context.setSinkId(await idOf(name))
    } catch (error) {
      return (error as Error).message
    }
  }
  /** Moves the contexts that play to another device. Returns why one could not go. */
  const moveSink = async (device: string) => {
    const results = await Promise.all(
      contexts.filter((c) => !c.retired).map(({ context }) => route(context, device)),
    )
    const why = results.find(Boolean)
    if (!why) sink = device
    return why
  }
  const AudioContextProxy: typeof AudioContext = new Proxy(NativeContext, {
    construct(target, args, newTarget) {
      // not for a subclass, nor with options of its own
      const ready =
        !warmup && !silent && !args[0] && newTarget === AudioContextProxy ? pooled() : undefined
      // a silent context has no output from its first sample on: none would leak before a later change
      const made = silent && !warmup ? [{ ...args[0], sinkId: { type: 'none' } }] : args
      const context = ready ?? (Reflect.construct(target, made, newTarget) as AudioContext)
      if (warmup) hush(context)
      else if (silent && typeof (context as Sinking).sinkId !== 'object')
        fail(new Error('this browser cannot run silently'))
      else if (sink) void route(context, sink).then((why) => why && fail(new Error(why)))
      // listens to whatever reaches the destination, and is not part of the graph
      const entry: (typeof contexts)[number] = {
        context,
        tap: createAnalyser.call(context),
        site: site(),
        made: performance.now(),
        stops: [],
      }
      contexts.push(entry)
      if (!warmup) watch(entry)
      // without it the other pictures still work
      if (!warmup && meterSource) meterModule(context).catch(() => {})
      version++
      return context
    },
  })
  global.AudioContext = AudioContextProxy
  // periodic waves cannot be read back, so what they are made of is kept
  /** One cycle of each, and of what plays on each oscillator. */
  const cycles = new WeakMap<object, number[]>()
  const played = new WeakMap<AudioNode, number[]>()
  const cycleOf = (
    real: ArrayLike<number> | undefined,
    imag: ArrayLike<number> | undefined,
    plain?: boolean,
  ) => {
    // the first harmonics are all that can be seen
    const count = Math.min(64, Math.max(real?.length ?? 0, imag?.length ?? 0))
    const wave = Array.from({ length: 128 }, (_, i) => {
      let sum = 0
      for (let n = 1; n < count; n++) {
        const angle = (2 * Math.PI * n * i) / 128
        sum += (real?.[n] ?? 0) * Math.cos(angle) + (imag?.[n] ?? 0) * Math.sin(angle)
      }
      return sum
    })
    // as the browser does, unless told not to; one that is too big is cut to fit
    const peak = Math.max(...wave.map(Math.abs))
    const scale = plain ? Math.max(1, peak) : peak || 1
    return wave.map((x) => x / scale)
  }
  // so are the coefficients of an IIR filter
  const coefficients = new WeakMap<AudioNode, { feedforward: number[]; feedback: number[] }>()
  function keepCoefficients(
    node: AudioNode,
    feedforward?: Iterable<number>,
    feedback?: Iterable<number>,
  ) {
    if (feedforward && feedback)
      coefficients.set(node, { feedforward: [...feedforward], feedback: [...feedback] })
  }
  const NativeWave = window.PeriodicWave
  global.PeriodicWave = new Proxy(NativeWave, {
    construct(target, args, newTarget) {
      const wave = Reflect.construct(target, args, newTarget)
      const options = args[1] as PeriodicWaveOptions | undefined
      cycles.set(wave, cycleOf(options?.real, options?.imag, options?.disableNormalization))
      return wave
    },
  })
  const { setPeriodicWave } = OscillatorNode.prototype
  OscillatorNode.prototype.setPeriodicWave = function (wave) {
    setPeriodicWave.call(this, wave)
    const cycle = cycles.get(wave)
    if (cycle) played.set(this, cycle)
  }

  // factories
  for (const proto of [BaseAudioContext.prototype, NativeContext.prototype] as any[]) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (!name.startsWith('create')) continue
      const original = proto[name]
      proto[name] = function (this: BaseAudioContext, ...args: unknown[]) {
        const result = original.apply(this, args)
        if (result instanceof NativeWave) {
          const [real, imag, options] = args as [number[], number[], PeriodicWaveConstraints?]
          cycles.set(result, cycleOf(real, imag, options?.disableNormalization))
        }
        if (result instanceof IIRFilterNode)
          keepCoefficients(result, args[0] as number[], args[1] as number[])
        return result instanceof AudioNode ? register(result) : result
      }
    }
  }

  // connections
  const { connect, disconnect } = AudioNode.prototype as any
  const targetOf = (destination: unknown) => {
    if (destination instanceof AudioParam) {
      const owner = paramOwner.get(destination)
      return owner && { id: owner.instance.id, key: owner.instance.node.key, param: owner.name }
    }
    if (destination instanceof AudioDestinationNode) {
      const i = contexts.findIndex((c) => c.context === destination.context)
      const key = `destination:${i}`
      return i < 0 ? undefined : { id: key, key, param: undefined }
    }
    const instance = instances.get(destination as AudioNode)
    return instance && { id: instance.id, key: instance.node.key, param: undefined }
  }
  // mute and solo: each connection goes through a gain of its own, which they close
  let mix: Mix = { muted: [], soloed: [], bypassed: [] }
  /** What they leave open, or nothing while all is. */
  let routing: ReturnType<typeof mixOf> | undefined
  /** The connections that have a gate. */
  const gated = new Set<WeakRef<Out>>()
  /** Gates that a bypass connected to others: in front of a bypassed node, to those behind it. */
  let joins: { from: WeakRef<GainNode>; to: WeakRef<GainNode> }[] = []
  /** Seconds that a gate takes to open or close, so that it does not click. */
  const RAMP = 0.02
  const setGate = (out: Out, ramp: boolean) => {
    const edge = edges.get(out.key)
    const level = !routing || !edge || routing.open(edge) ? 1 : 0
    if (out.level === level) return
    out.level = level
    const { gain, context } = out.gate!
    if (!ramp) {
      gain.value = level
      return
    }
    const now = context.currentTime
    const from = gain.value
    cancelScheduledValues.call(gain, now)
    setValueAtTime.call(gain, from, now)
    linearRampToValueAtTime.call(gain, level, now + RAMP)
  }
  /** The key of the node that a connection goes to. */
  const targetKey = (out: Out) => edges.get(out.key)?.to ?? ''
  /**
   * The gates in front of each bypassed group, with the gates behind it that each is joined to:
   * a cable that comes in from outside, and the cables out of the group that its sound reaches
   * by the cables inside, instance by instance.
   */
  const joinsOf = (outs: Out[], groups: string[][]) => {
    const want = new Map<GainNode, Set<GainNode>>()
    for (const keys of groups) {
      const inside = new Set(keys)
      const audio = (out: Out) => out.param === undefined
      for (const into of outs) {
        if (!audio(into) || inside.has(into.from!) || !inside.has(targetKey(into))) continue
        const reached = new Set<number | string>([into.to])
        for (const id of reached)
          for (const out of outs)
            if (out.owner === id && audio(out) && inside.has(targetKey(out))) reached.add(out.to)
        for (const out of outs) {
          if (!audio(out) || !reached.has(out.owner!) || inside.has(targetKey(out))) continue
          want.set(into.gate!, (want.get(into.gate!) ?? new Set()).add(out.gate!))
        }
      }
    }
    return want
  }
  /** Whether a bypass takes the node off a connection: it goes out of a group to outside of it. */
  const isCut = (out: Out, groups: string[][]) =>
    groups.some((keys) => keys.includes(out.from!) && !keys.includes(targetKey(out)))
  /** Connects or disconnects a node and a gate, which the code may have taken off already. */
  const cutOrJoin = (cut: boolean, from: AudioNode, to: AudioNode, output = 0) => {
    try {
      if (cut) disconnect.call(from, to, output)
      else connect.call(from, to, output)
    } catch {
      // gone with its gate
    }
  }
  /**
   * Lets what goes into a bypassed node go on to what it goes out to, with the connections that
   * are there and no node of its own: the gate of each cable in is connected to the gate of
   * each cable out, and the node is taken off the gates of its output.
   */
  const rebypass = () => {
    const outs: Out[] = []
    for (const ref of gated) {
      const out = ref.deref()
      if (out?.gate) outs.push(out)
    }
    const want = joinsOf(outs, mix.bypassed)
    const had = new Set<string>()
    const ids = new WeakMap<GainNode, number>()
    let count = 0
    const id = (gate: GainNode) => ids.get(gate) ?? (ids.set(gate, ++count), count)
    for (const { from, to } of joins) {
      const [a, b] = [from.deref(), to.deref()]
      if (!a || !b) continue
      if (want.get(a)?.has(b)) had.add(`${id(a)}>${id(b)}`)
      else cutOrJoin(true, a, b)
    }
    const next: typeof joins = []
    for (const [a, set] of want)
      for (const b of set) {
        if (!had.has(`${id(a)}>${id(b)}`)) cutOrJoin(false, a, b)
        next.push({ from: new WeakRef(a), to: new WeakRef(b) })
      }
    joins = next
    for (const out of outs) {
      const cut = isCut(out, mix.bypassed)
      const source = out.source?.deref()
      if (!source || !!out.cut === cut) continue
      cutOrJoin(cut, source, out.gate!, out.output)
      out.cut = cut
    }
  }
  /** After a change of what is muted, or of what is connected. */
  const reroute = () => {
    const sinks = contexts.map((_, i) => `destination:${i}`)
    routing =
      mix.muted.length || mix.soloed.length || mix.bypassed.length
        ? routes([...edges.values()], mix, sinks)
        : undefined
    for (const ref of gated) {
      const out = ref.deref()
      if (out) setGate(out, true)
      else gated.delete(ref)
    }
    rebypass()
  }
  /** Connects by way of a gate, closed until it is set. Throws what `connect` would. */
  const through = (from: AudioNode, to: unknown, output: number, input: number) => {
    const gate = createGain.call(from.context)
    gate.gain.value = 0
    connect.call(from, gate, output)
    try {
      if (to instanceof AudioParam) connect.call(gate, to)
      else connect.call(gate, to, 0, input)
    } catch (error) {
      disconnect.call(from, gate, output)
      throw error
    }
    return gate
  }
  /** Connects the meter of the destination, which hears what reaches it. */
  const monitor = (from: AudioNode, context: BaseAudioContext, output: number) => {
    const tap = contexts.find((c) => c.context === context)?.tap
    if (tap) connect.call(from, tap, output)
  }
  /** Connecting again does nothing, but restores a tap that `disconnect()` removed. */
  const retap = (audioNode: AudioNode, key: string) => {
    for (const tap of [meters.get(key), ears.get(key), ...scopes.values()]) {
      if (tap?.key !== key || !tap.analyser) continue
      try {
        connect.call(audioNode, tap.analyser, tap.output)
      } catch {
        // another context
      }
    }
  }
  /** The edge of a connection, made when it is the first. */
  const edgeOf = (from: string, { key, param, output, input }: Out, to: string) => {
    const found = edges.get(key)
    if (found) return found
    const edge: ReportEdge = { from, to, param, output, input, sites: [], live: 0, total: 0 }
    edges.set(key, edge)
    version++
    // a new cable can open others: a way to what is soloed
    if (routing) reroute()
    return edge
  }
  ;(AudioNode.prototype as any).connect = function (this: AudioNode, ...args: any[]) {
    const instance = instances.get(this)
    const to = targetOf(args[0])
    if (!instance || !to) return connect.apply(this, args)
    const output: number = args[1] ?? 0
    const input: number = args[2] ?? 0
    const from = instance.node.key
    const key = `${from}>${to.key}.${to.param ?? ''}:${output}:${input}`
    const found = instance.outs.find((o) => o.key === key && o.to === to.id)
    const made: Out = {
      key,
      to: to.id,
      param: to.param,
      output,
      input,
      source: new WeakRef(this),
      from,
      owner: instance.id,
    }
    // a warm-up is silent, and nothing is muted in it
    if (warmup) connect.apply(this, args)
    else if (!found) made.gate = through(this, args[0], output, input)
    if (made.gate && args[0] instanceof ConvolverNode) count(args[0], made.gate)
    if (made.gate && args[0] instanceof AudioParam && !instance.node.voiced)
      tapParam(made.gate, args[0])
    const edge = edgeOf(from, made, to.key)
    addSite(edge.sites)
    retap(this, from)
    const toSpeakers = args[0] instanceof AudioDestinationNode
    if (!found) {
      edge.live++
      edge.total++
      instance.outs.push(made)
      instance.tally.edges.push(key)
      if (made.gate) {
        made.ref = new WeakRef(made)
        gated.add(made.ref)
        setGate(made, false)
        if (toSpeakers) monitor(made.gate, this.context, 0)
        if (mix.bypassed.length) rebypass()
      }
    }
    if (warmup && toSpeakers) monitor(this, this.context, output)
    return args[0] instanceof AudioNode ? args[0] : undefined
  }
  ;(AudioNode.prototype as any).disconnect = function (this: AudioNode, ...args: any[]) {
    const instance = instances.get(this)
    if (!instance) return disconnect.apply(this, args)
    const [first, output, input] = args
    const to = typeof first === 'object' ? targetOf(first) : undefined
    const gone = instance.outs.filter(
      (o) =>
        first === undefined ||
        (typeof first === 'number'
          ? o.output === first
          : o.to === to?.id &&
            o.param === to?.param &&
            (output === undefined || o.output === output) &&
            (input === undefined || o.input === input)),
    )
    // a node or param is reached by way of gates, which are what `this` is connected to
    if (typeof first === 'object' && gone.some((o) => o.gate)) {
      for (const o of gone) if (o.gate && !o.cut) disconnect.call(this, o.gate, o.output)
    } else disconnect.apply(this, args)
    // an analyser goes on being listened to, whatever the code takes off it
    const ear = ears.get(instance.node.key)?.analyser
    if (ear) connect.call(this, ear)
    instance.outs = instance.outs.filter((o) => !gone.includes(o))
    for (const out of gone) {
      drop(out)
      const at = instance.tally.edges.indexOf(out.key)
      if (at >= 0) instance.tally.edges.splice(at, 1)
      if (!out.gate) continue
      disconnect.call(out.gate)
      untapParam(out.gate)
      if (out.ref) gated.delete(out.ref)
    }
    if (mix.bypassed.length) rebypass()
  }

  // before patching: changes made from the app are not part of what the code does
  const { cancelScheduledValues, setValueAtTime, linearRampToValueAtTime } = AudioParam.prototype
  /** A short ramp to the new value, to avoid a click. */
  const set = (key: string, name: string, value: number) => {
    const audioNode = latest.get(key)?.deref()
    if (audioNode && setWam(audioNode, name, value)) return
    const param = audioNode && paramsOf(audioNode).find(([n]) => n === name)?.[1]
    if (!param) return
    const now = audioNode.context.currentTime
    const to = Math.min(param.maxValue, Math.max(param.minValue, value))
    const from = param.value
    cancelScheduledValues.call(param, now)
    setValueAtTime.call(param, from, now)
    linearRampToValueAtTime.call(param, to, now + 0.03)
  }

  /**
   * Sets a property, to hear it or only to learn whether the browser takes it.
   * Returns why it doesn't.
   */
  const setProp = (key: string, name: string, value: Primitive, keep: boolean) => {
    const audioNode = latest.get(key)?.deref()
    const setter = audioNode && settersOf(audioNode).find(([n]) => n === name)?.[1]
    if (!setter) return 'no node is there to try it on'
    const before = (audioNode as any)[name]
    if (keep) keepFirst(audioNode!, name)
    try {
      setter.call(audioNode, value)
      if (!keep) setter.call(audioNode, before)
    } catch (error) {
      return (error as Error).message
    }
  }

  // parameters
  const noteParam = (param: AudioParam, how: string) => {
    const owner = paramOwner.get(param)
    if (!owner) return
    const use = (owner.instance.node.params[owner.name] ??= { calls: {}, sites: [] })
    use.calls[how] = (use.calls[how] ?? 0) + 1
    addSite(use.sites)
  }
  // the earliest value scheduled on a param that may not have taken effect yet
  const scheduled = new WeakMap<AudioParam, { value: number; time: number }>()
  for (const name of Object.getOwnPropertyNames(AudioParam.prototype)) {
    const { value } = Object.getOwnPropertyDescriptor(AudioParam.prototype, name)!
    if (name === 'constructor' || typeof value !== 'function') continue
    ;(AudioParam.prototype as any)[name] = function (this: AudioParam, ...args: unknown[]) {
      noteParam(this, name)
      const result = value.apply(this, args)
      if (name === 'setValueAtTime') {
        const [to, time] = args.map(Number) as [number, number]
        const earliest = scheduled.get(this)?.time ?? Infinity
        if (time < earliest) scheduled.set(this, { value: to, time })
      }
      return result
    }
  }
  const valueProp = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value')!
  Object.defineProperty(AudioParam.prototype, 'value', {
    ...valueProp,
    set(this: AudioParam, next: number) {
      noteParam(this, 'value')
      valueProp.set!.call(this, next)
    },
  })

  // timers keep the site that was active when they were set up
  for (const name of ['setTimeout', 'setInterval']) {
    const original = global[name].bind(window)
    global[name] = (callback: (...a: unknown[]) => unknown, ...rest: unknown[]) => {
      const captured = stack.slice(-1)
      const id: number = original(
        (...args: unknown[]) => {
          if (name === 'setTimeout') timers.delete(id)
          const previous = stack.splice(0, stack.length, ...captured)
          inTimer++
          try {
            return callback(...args)
          } finally {
            inTimer--
            stack.splice(0, stack.length, ...previous)
          }
        },
        ...rest,
      )
      timers.add(id)
      return id
    }
  }
  HTMLMediaElement.prototype.play = function () {
    playing.add(this)
    return nativePlay.call(this)
  }

  const fail = (error: any) => errors.push(String(error?.stack ?? error?.message ?? error))
  addEventListener('error', (e) => fail(e.error ?? e.message))
  addEventListener('unhandledrejection', (e) => fail(e.reason))
  addEventListener('securitypolicyviolation', (e) => {
    errors.push(`CSP blocked ${e.violatedDirective} ${e.blockedURI}`)
    refused.push({ url: e.blockedURI, directive: e.violatedDirective })
  })

  // virtual files: the blob URLs must be made inside the iframe
  const files = new Map<string, string>()
  const blobUrl = (source: string) =>
    URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  const { addModule } = AudioWorklet.prototype
  AudioWorklet.prototype.addModule = function (url, options) {
    return addModule.call(this, files.get(String(url).replace(/^\.\//, '')) ?? url, options)
  }

  let meterSource = ''
  const { samples, glimpse, peakOf, settingOf, analysisOf, peaksOf, curveOf } = makeReadings()
  const { pairs, pairOf, counters, count, loudness, loudnessOf, unmeasure, meterModule } = makeTaps(
    {
      NativeWorkletNode,
      nativeConnect,
      nativeDisconnect,
      nativeStart,
      createGain,
      createChannelSplitter,
      createAnalyser,
      createConstantSource,
      addModule,
      blobUrl,
      meterSource: () => meterSource,
    },
  )

  /** Time a browser is given to start a context by itself. Some devices are slow to open. */
  const START = 1000
  /** Notes what `blocked` asks of a context. */
  const watch = (entry: (typeof contexts)[number]) => {
    const { context } = entry
    context.addEventListener('statechange', () => {
      if (nativeState.call(context) === 'running') entry.started = true
    })
    context.suspend = () => {
      entry.held = true
      const resumed = resuming.get(context)
      return resumed ? resumed.then(() => nativeSuspend.call(context)) : nativeSuspend.call(context)
    }
  }
  /**
   * The button that starts audio which the browser holds back. Only a tap on it
   * counts: a click in the page of the app is not one in this frame.
   */
  let unlock: HTMLButtonElement | undefined
  const offerUnlock = () => {
    if (unlock) return
    unlock = document.createElement('button')
    unlock.textContent = 'Tap to enable sound'
    // only a target for the tap: the page of the app draws what is seen
    // the policy of this page allows styles set by script only
    Object.assign(unlock.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      cursor: 'pointer',
    })
    unlock.addEventListener('click', () => {
      for (const { context, retired, held } of contexts)
        if (!retired && !held) void nativeResume.call(context)
      // anew, as the system may have ended those that waited, say behind a locked screen
      for (const context of pool.splice(0)) void nativeClose.call(context)
      fill(POOL)
    })
    document.body.append(unlock)
  }
  const isBlocked = () => {
    const blocked = contexts.some(
      (c) =>
        !warmup &&
        !c.retired &&
        !c.started &&
        !c.held &&
        performance.now() - c.made > START &&
        // also `interrupted`, a state of WebKit that the types do not know
        !['running', 'closed'].includes(nativeState.call(c.context)),
    )
    if (blocked) offerUnlock()
    return blocked
  }

  const status = (): FrameStatus => {
    const active = contexts.filter((c) => !c.retired)
    return {
      version,
      contexts: active.map(({ context }) => ({
        state: nativeState.call(context),
        time: context.currentTime,
      })),
      blocked: isBlocked(),
      levels: active.map(({ tap }) => peakOf(glimpse(tap))),
      errors,
      refused,
      gui: guiSize,
    }
  }

  /**
   * The node that a Web Audio Module gives as its own, which is known once the module is made: a
   * module may have other nodes with its functions inside it, such as that of its parameters, and
   * those are no modules. It is not by what the node extends, as only some are a `WamNode`.
   */
  const markModules = () => {
    for (const [key, ref] of latest) {
      const audioNode = ref.deref() as any
      const node = nodes.get(key)
      if (!node || node.wam || !audioNode || !isWam(audioNode)) continue
      if (audioNode.module?.audioNode !== audioNode) continue
      node.wam = true
      version++
    }
  }

  /**
   * A `wamParam` is a node and a meter that stand in for a parameter of a module: the graph has
   * what is connected to it connected to that parameter, and nothing of them.
   */
  const withBridges = (report: Report): Report => {
    let { nodes, edges } = report
    for (const { source, meter, target, id } of bridges) {
      const keyOf = (audioNode: AudioNode | undefined) =>
        audioNode && instances.get(audioNode)?.node.key
      const [from, through, to] = [keyOf(source), keyOf(meter), keyOf(target.deref())]
      if (!from || !through || !to) continue
      nodes = nodes.filter((n) => n.key !== from && n.key !== through)
      edges = edges
        .filter((e) => e.from !== from)
        .flatMap((e) =>
          e.to === from ? (e.param === 'offset' ? [{ ...e, to, param: id }] : []) : [e],
        )
    }
    return { ...report, nodes, edges }
  }

  const state = (): FrameState => {
    adapt((l) => l.label())
    markModules()
    const report: Report = {
      contexts: contexts.map((c) => ({ site: c.site, retired: c.retired })),
      nodes: [...nodes.values()],
      edges: [...edges.values()],
      reached: [...reached],
    }
    return { ...status(), report: withBridges(report) }
  }

  /** What a node shows as a picture besides its values. */
  const addPicture = (audioNode: AudioNode, result: NodeLive) => {
    if (audioNode instanceof OscillatorNode && audioNode.type === 'custom') {
      const cycle = played.get(audioNode)
      if (cycle) result.cycle = cycle
    }
    if (audioNode instanceof AudioBufferSourceNode && audioNode.buffer)
      result.peaks = peaksOf(audioNode.buffer)
    if (audioNode instanceof ConvolverNode)
      result.channels = {
        input: counters.get(audioNode)?.input ?? 1,
        buffer: audioNode.buffer?.numberOfChannels ?? 0,
      }
    const iir = coefficients.get(audioNode)
    if (iir) result.coefficients = { ...iir, sampleRate: audioNode.context.sampleRate }
    if (audioNode instanceof WaveShaperNode && audioNode.curve?.length)
      result.curve = curveOf(audioNode.curve)
  }

  const lastOf = (data: Float32Array) => data[data.length - 1]!
  const liveNode = (node: ReportNode): NodeLive => {
    const { key, created, started, ended } = node
    const result: NodeLive = { created, started, ended, params: {}, settings: {} }
    const audioNode = latest.get(key)?.deref()
    if (audioNode) {
      for (const [name, param] of paramsOf(audioNode)) {
        // a voice is often set up to start a moment later: show what it will play with
        const next = scheduled.get(param)
        const waiting =
          next && next.time > audioNode.context.currentTime && param.value === param.defaultValue
        const own = waiting ? next.value : param.value
        // what is connected to it is added to what it is set to, and it is held to its range
        const tap = paramTaps.get(param)
        const value = tap?.gates.size
          ? Math.min(param.maxValue, Math.max(param.minValue, own + lastOf(glimpse(tap.analyser))))
          : own
        result.params[name] = {
          value,
          default: param.defaultValue,
          min: param.minValue,
          max: param.maxValue,
        }
      }
      Object.assign(result.params, wamParamsOf(audioNode))
      for (const [name] of settersOf(audioNode))
        result.settings[name] = settingOf(name, (audioNode as any)[name])
      const ear = ears.get(key)?.analyser
      if (ear) result.analysis = analysisOf(audioNode as AnalyserNode, ear)
      addPicture(audioNode, result)
    }
    const meter = meters.get(key)?.analyser
    if (meter) {
      const data = glimpse(meter)
      result.signal = { peak: peakOf(data), value: data[data.length - 1]! }
    }
    return result
  }

  const scopeData = (
    analyser: AnalyserNode,
    { stereo, loudness: loud }: ScopeRequest,
  ): ScopeData => {
    const spectrum = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(spectrum)
    const data: ScopeData = {
      wave: samples(analyser),
      spectrum,
      sampleRate: analyser.context.sampleRate,
    }
    if (stereo) {
      const [left, right] = pairOf(analyser).sides.map(samples)
      data.left = left
      data.right = right
    }
    if (loud) data.loudness = loudnessOf(analyser)
    return data
  }

  /** What the page has made, and what of it is the app's. */
  const engineCounts = () => {
    let created = 0
    let collectedCount = 0
    for (const node of nodes.values()) {
      created += node.created
      collectedCount += node.collected
    }
    let connections = 0
    for (const edge of edges.values()) connections += edge.live
    let gates = 0
    for (const ref of gated) {
      if (ref.deref()) gates++
      else gated.delete(ref)
    }
    let taps = contexts.filter((c) => !c.retired).length
    for (const map of [meters, ears, scopes])
      for (const tap of map.values()) if (tap.analyser) taps++
    // each has a gain, a splitter and two analysers
    taps += pairs.size * 4
    for (const ref of paramTapRefs)
      if (ref.deref()) taps++
      else paramTapRefs.delete(ref)
    // a worklet and a source
    for (const meter of loudness.values()) if (meter.node) taps += 2
    return { created, held: created - collectedCount, connections, gates, taps }
  }
  /**
   * How the audio clock keeps up: it is read with the wall clock, and what it loses is a stop
   * of the audio thread. Only while running, so that waiting to start is not a loss.
   */
  const clockOf = (entry: (typeof contexts)[number]) => {
    const { context, stops } = entry
    if (nativeState.call(context) !== 'running') {
      entry.base = entry.last = undefined
      stops.length = 0
      return { lag: 0, stall: 0 }
    }
    const now = performance.now() / 1000
    const behind = now - context.currentTime
    entry.base ??= behind
    const lag = behind - entry.base
    if (entry.last !== undefined) stops.push({ at: now, ms: (behind - entry.last) * 1000, lag })
    entry.last = behind
    while (stops[0] && stops[0].at < now - 10) stops.shift()
    // as far behind as it was, for the clock catches up when the thread is free again
    return {
      lag: Math.max(0, ...stops.map((s) => s.lag)),
      stall: Math.max(0, ...stops.map((s) => s.ms)),
    }
  }

  const live = (wanted: ScopeRequest[]): FrameLive => {
    const ids = wanted.map((s) => `${s.key}|${s.output}`)
    for (const [id, tap] of scopes) {
      if (ids.includes(id)) continue
      close(tap)
      scopes.delete(id)
    }
    const found: Record<string, ScopeData> = {}
    const read = new Set<AnalyserNode>()
    const measured = new Set<AnalyserNode>()
    const look = (id: string, analyser: AnalyserNode, request: ScopeRequest) => {
      found[id] = scopeData(analyser, request)
      if (request.stereo) read.add(analyser)
      if (request.loudness) measured.add(analyser)
    }
    for (const [i, request] of wanted.entries()) {
      const { key, output } = request
      const id = ids[i]!
      const destination = key.startsWith('destination:') && contexts[Number(key.split(':')[1])]
      if (destination) {
        look(id, destination.tap, request)
        continue
      }
      let tap = scopes.get(id)
      if (!tap) {
        tap = { key, output, inputs: new Set() }
        scopes.set(id, tap)
        const audioNode = latest.get(key)?.deref()
        if (audioNode) attach(tap, audioNode)
      }
      if (tap.analyser) look(id, tap.analyser, request)
    }
    for (const [analyser, { upmix }] of pairs) {
      if (read.has(analyser)) continue
      nativeDisconnect.call(analyser, upmix)
      pairs.delete(analyser)
    }
    for (const [analyser, meter] of loudness) {
      if (!measured.has(analyser)) unmeasure(analyser, meter)
    }
    const all = Object.fromEntries([...nodes].map(([key, node]) => [key, liveNode(node)]))
    const counts = engineCounts()
    for (const [i, entry] of contexts.entries()) {
      const { context, tap } = entry
      const signal = { peak: peakOf(glimpse(tap)), value: 0 }
      const sinking: Sinking = context
      const output = {
        sampleRate: context.sampleRate,
        baseLatency: context.baseLatency,
        outputLatency: context.outputLatency ?? 0,
        channels: context.destination.channelCount,
        maxChannels: context.destination.maxChannelCount,
        device: typeof sinking.sinkId === 'string' && sinking.sinkId ? sink : '',
        silent: typeof sinking.sinkId === 'object' && sinking.sinkId?.type === 'none',
        sinkable: typeof sinking.setSinkId === 'function',
      }
      all[`destination:${i}`] = {
        output,
        created: 1,
        started: 0,
        ended: 0,
        params: {},
        settings: {},
        signal,
        engine: { ...counts, ...clockOf(entry) },
      }
    }
    const clipList = [...clips].map(([id, clip]) => {
      const { name, state, clock } = clip
      return {
        id,
        name,
        site: clipSites.get(clip),
        state,
        // the clock makes events a little ahead of what is heard
        cycle: clock?.running ? Math.max(0, clock.cycle - clock.lookahead * clock.cps) : 0,
      }
    })
    return {
      ...status(),
      clips: clipList,
      notes: clipNotes.splice(0),
      says: { ...said },
      nodes: all,
      scopes: found,
    }
  }

  /** Time shortly ahead, so the first samples of a note are not missed. */
  const LEAD = 0.02
  const clock = () => contexts.findLast((c) => !c.retired)?.context

  async function play(name: string, args: (number | 'time' | undefined)[], silent?: boolean) {
    try {
      const fn = instruments.get(name)
      if (!fn) throw new Error(`no instrument named "${name}"`)
      const context = clock()
      if (!context) throw new Error('no AudioContext to play on')
      // a note played while the file still loads is a voice, as any other
      inTimer++
      let made: unknown
      try {
        made = fn(...args.map((a) => (a === 'time' ? context.currentTime + LEAD : a)))
      } finally {
        inTimer--
      }
      const voice: any = await made
      if (typeof voice?.release !== 'function') return undefined
      voices.set(++nextVoice, voice)
      return nextVoice
    } catch (error) {
      if (!silent) fail(error)
    }
  }

  async function release(id: number) {
    const voice = voices.get(id)
    voices.delete(id)
    try {
      await voice?.release(clock()?.currentTime ?? 0)
    } catch (error) {
      fail(error)
    }
  }

  const toggle = (id: number, action: 'start' | 'stop') => {
    try {
      clips.get(id)?.[action]()
    } catch (error) {
      fail(error)
    }
  }

  /**
   * Ends the run: what it started is stopped and what is known of it forgotten. Its
   * code cannot be unloaded, but its timers are cleared and its contexts closed.
   */
  const reset = () => {
    for (const clip of clips.values()) {
      try {
        clip.stop()
      } catch (error) {
        fail(error)
      }
    }
    for (const id of timers) clearTimeout(id)
    timers.clear()
    for (const id of wamTimers) clearInterval(id)
    wamTimers.clear()
    closeGui()
    for (const [analyser, meter] of loudness) unmeasure(analyser, meter)
    for (const element of playing) element.pause()
    playing.clear()
    global.speechSynthesis?.cancel()
    for (const { context } of contexts)
      if (context.state !== 'closed') void nativeClose.call(context).catch(() => {})
    for (const map of [variables, nodes, edges, homes, latest, kept, meters, scopes, ears, pairs])
      map.clear()
    for (const map of [instruments, voices, clips, voiced, firstCalled, files, madeBy]) map.clear()
    clipNotes.length = 0
    for (const id of Object.keys(said)) delete said[id]
    lastClip = 0
    wasStopped.clear()
    runtimeUrl = ''
    reached.clear()
    for (const list of [contexts, errors, refused, stack, changed, reads, waiting, bridges])
      list.length = 0
    gated.clear()
    joins = []
    mix = { muted: [], soloed: [], bypassed: [] }
    routing = undefined
    topLevel.made = undefined
    unlock?.remove()
    unlock = undefined
    library = undefined
  }

  const run = async (request: Extract<Request, { type: 'run' }>) => {
    warmup = request.warmup
    sink = request.sink
    silent = request.silent
    mix = request.mix
    reroute()
    meterSource = request.meter
    instrumentSites = new Set(request.instrumentSites)
    // other ways to make a sound
    if (warmup) {
      HTMLMediaElement.prototype.play = () => Promise.resolve()
      if (global.speechSynthesis) global.speechSynthesis.speak = () => {}
    }
    if (request.libraryTweaks) library = createLibraries(host)
    for (const [name, source] of Object.entries(request.files)) files.set(name, blobUrl(source))
    // no import map: a frame that has loaded modules may not take one any more
    let { code } = request
    if (request.runtime) code = withRuntime(code, request.runtime)
    loading = true
    await load(blobUrl(code)).catch(fail)
    loading = false
    return state()
  }

  /** The code with the imports of the runtime pointed at the one module of it that there is. */
  function withRuntime(code: string, source: string) {
    const url = (runtimeUrl ||= blobUrl(source))
    return code.replace(RUNTIME_IMPORT, (_, before, quote) => `${before}${quote}${url}${quote}`)
  }

  /** Runs what the document got at its end, in a module that has the names of the first one. */
  const extend = async (request: Extract<Request, { type: 'extend' }>) => {
    const { imports, names, runtime } = request
    const code = runtime ? withRuntime(request.code, runtime) : request.code
    instrumentSites = new Set(request.instrumentSites)
    // on the line of the code: line numbers stay
    // a slider variable is taken to be assigned, and follows what it is set to later
    const held = imports.filter((name) => variables.has(name))
    const fixed = imports.filter((name) => !variables.has(name))
    const before =
      (fixed.length ? `const { ${fixed.join(', ')} } = __w.scopeNow();` : '') +
      (held.length ? `let { ${held.join(', ')} } = __w.scopeNow();` : '') +
      held.map((name) => `__w.variable('${name}', (v) => (${name} = v));`).join('')
    const after = names.length ? `\n;__w.scope?.({ ${names.join(', ')} });` : ''
    loading = true
    await load(blobUrl(before + code + after)).catch(fail)
    loading = false
    return state()
  }

  /** A slider variable of the code was moved. */
  const setVariable = (name: string, value: number) => {
    if (name in scope) scope[name] = value
    for (const set of variables.get(name) ?? []) set(value)
  }

  /** The numbers of the code that were changed: those that are read just once are named. */
  const setNumbers = (values: readonly (readonly [number, number])[]) => {
    for (const [id, value] of values) changed[id] = value
    // read just once: likely set up at the start, and not to be read again
    return values.map(([id]) => id).filter((id) => reads[id] === 1)
  }

  const resume = () => {
    // without a user gesture `resume` never settles, so don't wait for it
    for (const { context, retired } of contexts) if (!retired) void context.resume()
    // in a warm-up `resume` was replaced, and does nothing
  }

  const handle = async (request: Request) => {
    if (request.type === 'report') return state()
    if (request.type === 'extend') return extend(request)
    if (request.type === 'reset') return reset()
    if (request.type === 'set') return set(request.key, request.param, request.value)
    if (request.type === 'gui') return request.open ? openGui(request.key) : closeGui()
    if (request.type === 'state') return stateOf(request.key)
    if (request.type === 'setProp')
      return setProp(request.key, request.prop, request.value, request.keep)
    if (request.type === 'variable') return setVariable(request.name, request.value)
    if (request.type === 'numbers') return setNumbers(request.values)
    if (request.type === 'live') return live(request.scopes)
    if (request.type === 'mix') {
      mix = request.mix
      return reroute()
    }
    if (request.type === 'play') return play(request.name, request.args, request.silent)
    if (request.type === 'release') return release(request.voice)
    if (request.type === 'clip') return toggle(request.id, request.action)
    if (request.type === 'sink') return moveSink(request.device)
    if (request.type === 'resume') return resume()
    return run(request)
  }

  addEventListener('message', (event) => {
    if (event.source !== parent || event.data !== 'port') return
    const port = event.ports[0]!
    port.addEventListener('message', async ({ data }) => {
      const value = await handle(data.request)
      // sample buffers are moved, not copied
      const buffers = Object.values((value as Partial<FrameLive>)?.scopes ?? {}).flatMap((s) => [
        s.wave.buffer,
        s.spectrum.buffer,
      ])
      port.postMessage({ id: data.id, value }, buffers)
    })
    port.start()
    port.postMessage({ id: 0 })
  })
}
