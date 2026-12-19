/* oxlint-disable unicorn/consistent-function-scoping -- `frame` is sent to the iframe as text, so its helpers have to stay inside it */
// Runs inside the sandbox iframe, before any user code. It is sent there as
// source text, so the function must not use anything declared outside of it
// (types are fine).
// Native methods are taken off their prototypes on purpose, and called with `this`.
/* oxlint-disable typescript/unbound-method */
import type {
  Loudness,
  Mix,
  mixOf,
  NodeLive,
  Primitive,
  Report,
  ReportEdge,
  ReportNode,
  ScopeData,
  Setting,
} from '@wada-wada/graph'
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
  // the notes that clips made, until the app asks for them
  const clipNotes: ClipNote[] = []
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
  global.__w = {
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
    clip: (clip: ClipLike) => void clips.set(clips.size + 1, clip),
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
      stack.length = depth
      return value
    },
  }
  const site = (): number | undefined => stack[stack.length - 1]?.id
  let version = 0
  const addSite = (list: number[]) => {
    const id = site()
    if (id === undefined || list.includes(id)) return
    list.push(id)
    version++
  }
  const later = window.setTimeout.bind(window) // before timers are patched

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
    /** How `gated` knows it without holding it: a gate that nothing else holds is let go of. */
    ref?: WeakRef<Out>
  }
  const nodes = new Map<string, ReportNode>()
  const edges = new Map<string, ReportEdge>()
  const instances = new WeakMap<AudioNode, Instance>()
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

  function register<T extends AudioNode>(audioNode: T): T {
    if (instances.has(audioNode) || !heard(audioNode.context)) return audioNode
    const type = audioNode.constructor.name
    const { path, owner } = library?.creating() ?? {}
    // for a note of a library object, the object matters and not the line playing it
    const at = owner ? owner.site : site()
    const from = owner ? `of ${at ?? owner.type}` : (at ?? '?')
    const base = path ? `${from}:${type}:${path}` : `${from}:${type}`
    const { key, calls, voice } =
      path || owner ? { key: base, calls: undefined, voice: false } : keyOf(base)
    let node = nodes.get(key)
    if (!node) {
      node = {
        key,
        type,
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
            if (instance) addSite((instance.node.props[prop] ??= []))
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
  let mix: Mix = { muted: [], soloed: [] }
  /** What they leave open, or nothing while all is. */
  let routing: ReturnType<typeof mixOf> | undefined
  /** The connections that have a gate. */
  const gated = new Set<WeakRef<Out>>()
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
  /** After a change of what is muted, or of what is connected. */
  const reroute = () => {
    const sinks = contexts.map((_, i) => `destination:${i}`)
    routing =
      mix.muted.length || mix.soloed.length ? routes([...edges.values()], mix, sinks) : undefined
    for (const ref of gated) {
      const out = ref.deref()
      if (out) setGate(out, true)
      else gated.delete(ref)
    }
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
    const made: Out = { key, to: to.id, param: to.param, output, input }
    // a warm-up is silent, and nothing is muted in it
    if (warmup) connect.apply(this, args)
    else if (!found) made.gate = through(this, args[0], output, input)
    if (made.gate && args[0] instanceof ConvolverNode) count(args[0], made.gate)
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
      for (const o of gone) if (o.gate) disconnect.call(this, o.gate, o.output)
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
      if (out.ref) gated.delete(out.ref)
    }
  }

  // before patching: changes made from the app are not part of what the code does
  const { cancelScheduledValues, setValueAtTime, linearRampToValueAtTime } = AudioParam.prototype
  /** A short ramp to the new value, to avoid a click. */
  const set = (key: string, name: string, value: number) => {
    const audioNode = latest.get(key)?.deref()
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
  addEventListener('securitypolicyviolation', (e) =>
    errors.push(`CSP blocked ${e.violatedDirective} ${e.blockedURI}`),
  )

  // virtual files: the blob URLs must be made inside the iframe
  const files = new Map<string, string>()
  const blobUrl = (source: string) =>
    URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  const { addModule } = AudioWorklet.prototype
  AudioWorklet.prototype.addModule = function (url, options) {
    return addModule.call(this, files.get(String(url).replace(/^\.\//, '')) ?? url, options)
  }

  const samples = (analyser: AnalyserNode) => {
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    return data
  }
  const peakOf = (data: Float32Array) => {
    let peak = 0
    for (const x of data) peak = Math.max(peak, Math.abs(x))
    return peak
  }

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
      levels: active.map(({ tap }) => peakOf(samples(tap))),
      errors,
    }
  }

  const state = (): FrameState => {
    adapt((l) => l.label())
    const report: Report = {
      contexts: contexts.map((c) => ({ site: c.site, retired: c.retired })),
      nodes: [...nodes.values()],
      edges: [...edges.values()],
      reached: [...reached],
    }
    return { ...status(), report }
  }

  const settingOf = (name: string, value: unknown): Setting => {
    if (name === 'type' && value === 'custom') return { data: 'PeriodicWave' }
    if (value instanceof AudioBuffer) return { data: `AudioBuffer, ${value.duration.toFixed(2)} s` }
    if (ArrayBuffer.isView(value))
      return { data: `${value.constructor.name}, ${(value as Float32Array).length} points` }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      return { value }
    const empty = { buffer: 'AudioBuffer', curve: 'Float32Array' }[name] ?? 'object'
    return { data: value ? value.constructor.name : `${empty}, not set` }
  }

  /**
   * What an analyser of the code hears, as it is set, thinned to what a picture of it can
   * show. `analyser` is the one beside it.
   */
  const analysisOf = (theirs: AnalyserNode, analyser: AnalyserNode) => {
    analyser.fftSize = theirs.fftSize
    analyser.smoothingTimeConstant = theirs.smoothingTimeConstant
    // the least is below the most at every step, or the browser refuses it
    analyser.minDecibels = -10_000
    analyser.maxDecibels = theirs.maxDecibels
    analyser.minDecibels = theirs.minDecibels
    const data = samples(analyser)
    // from where the wave rises through zero, so that a steady tone stands still
    let start = 0
    for (let i = 1; i < data.length / 2; i++)
      if (data[i - 1]! < 0 && data[i]! >= 0) {
        start = i
        break
      }
    const wave = Array.from(
      { length: 128 },
      (_, i) => data[start + Math.floor((i * (data.length - start)) / 128)]!,
    )
    const bins = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(bins)
    const top = analyser.context.sampleRate / 2
    /** The bin at a place of an axis from 20 Hz to the top. */
    const binAt = (x: number) => Math.floor((20 * (top / 20) ** x * bins.length) / top)
    const spectrum = Array.from({ length: 64 }, (_, i) => {
      let most = 0
      const from = Math.min(bins.length - 1, binAt(i / 64))
      for (let bin = from; bin <= Math.max(from, binAt((i + 1) / 64) - 1); bin++)
        most = Math.max(most, bins[bin] ?? 0)
      return most / 255
    })
    return { wave, spectrum }
  }

  /** The peaks of each buffer, found once. */
  const peaksFound = new WeakMap<AudioBuffer, number[]>()
  const peaksOf = (buffer: AudioBuffer) => {
    let found = peaksFound.get(buffer)
    if (!found) {
      const data = buffer.getChannelData(0)
      found = Array.from({ length: 48 }, (_, i) =>
        peakOf(data.subarray((i * data.length) / 48, ((i + 1) * data.length) / 48)),
      )
      peaksFound.set(buffer, found)
    }
    return found
  }

  /** 64 points of each curve of a wave shaper, found once. */
  const curvesFound = new WeakMap<Float32Array, number[]>()
  const curveOf = (curve: Float32Array) => {
    let found = curvesFound.get(curve)
    if (!found) {
      found = Array.from(
        { length: 64 },
        (_, i) => curve[Math.round((i * (curve.length - 1)) / 63)]!,
      )
      curvesFound.set(curve, found)
    }
    return found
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
        const value = waiting ? next.value : param.value
        result.params[name] = {
          value,
          default: param.defaultValue,
          min: param.minValue,
          max: param.maxValue,
        }
      }
      for (const [name] of settersOf(audioNode))
        result.settings[name] = settingOf(name, (audioNode as any)[name])
      const ear = ears.get(key)?.analyser
      if (ear) result.analysis = analysisOf(audioNode as AnalyserNode, ear)
      addPicture(audioNode, result)
    }
    const meter = meters.get(key)?.analyser
    if (meter) {
      const data = samples(meter)
      result.signal = { peak: peakOf(data), value: data[data.length - 1]! }
    }
    return result
  }

  /**
   * Left and right of a tap, for the stereometer. An analyser passes on what it gets, so
   * they are read from its output, and only while one is asked for.
   */
  const pairs = new Map<AnalyserNode, { upmix: GainNode; sides: AnalyserNode[] }>()
  const STEREO_SAMPLES = 512
  const pairOf = (analyser: AnalyserNode) => {
    let pair = pairs.get(analyser)
    if (!pair) {
      // a splitter takes mono for the left channel only, so it is made stereo first
      const upmix = createGain.call(analyser.context)
      upmix.channelCount = 2
      upmix.channelCountMode = 'explicit'
      const splitter = createChannelSplitter.call(analyser.context, 2)
      nativeConnect.call(upmix, splitter)
      const sides = [0, 1].map((side) => {
        const one = createAnalyser.call(analyser.context)
        one.fftSize = STEREO_SAMPLES
        nativeConnect.call(splitter, one, side)
        return one
      })
      nativeConnect.call(analyser, upmix)
      pair = { upmix, sides }
      pairs.set(analyser, pair)
    }
    return pair
  }
  /**
   * The channels that reach a convolver, which Web Audio does not tell: a worklet beside
   * it, fed from the gates of its cables, counts those of what it gets. The convolver takes
   * two at most.
   */
  interface Counter {
    input: number
    feeds: Set<WeakRef<AudioNode>>
    node?: AudioWorkletNode
  }
  const counters = new WeakMap<AudioNode, Counter>()
  const counterModules = new WeakMap<BaseAudioContext, Promise<void>>()
  const counterSource = `registerProcessor('wada-channels', class extends AudioWorkletProcessor {
    n = -1
    process(inputs) {
      const n = inputs[0].length
      if (n !== this.n) this.port.postMessage((this.n = n))
      return true
    }
  })`
  const startCounter = async (target: ConvolverNode, counter: Counter) => {
    const { context } = target
    let loaded = counterModules.get(context)
    if (!loaded) {
      loaded = addModule.call(context.audioWorklet, blobUrl(counterSource))
      counterModules.set(context, loaded)
    }
    await loaded
    const node = new NativeWorkletNode(context, 'wada-channels', {
      numberOfOutputs: 0,
      channelCountMode: 'max',
    })
    node.port.addEventListener('message', ({ data }) => {
      counter.input = Math.min(2, Math.max(1, data as number))
    })
    node.port.start()
    // mono silence keeps it called, and does not change what it counts
    const zero = createConstantSource.call(context)
    nativeConnect.call(zero, node)
    nativeStart.call(zero)
    counter.node = node
    for (const ref of counter.feeds) {
      const feed = ref.deref()
      if (feed) nativeConnect.call(feed, node)
    }
  }
  /** `feed` is what reaches `target`. Without the worklet the input is taken to be stereo. */
  const count = (target: ConvolverNode, feed: AudioNode) => {
    let counter = counters.get(target)
    if (!counter) {
      const made: Counter = (counter = { input: 1, feeds: new Set() })
      counters.set(target, made)
      startCounter(target, made).catch((error) => {
        made.input = 2
        console.warn('no channel counter', error)
      })
    }
    counter.feeds.add(new WeakRef(feed))
    if (counter.node) nativeConnect.call(feed, counter.node)
  }
  /** The loudness of a tap, measured from the first time it is asked for. */
  interface Meter {
    node?: AudioWorkletNode
    /** Feeds silence: the worklet stops measuring when nothing reaches it. */
    zero?: ConstantSourceNode
    data?: Loudness
    /** `data` was looked at, so its peak may start over. */
    seen?: boolean
  }
  const loudness = new Map<AnalyserNode, Meter>()
  let meterSource = ''
  /** A context keeps the worklet, also over runs. */
  const modules = new WeakMap<BaseAudioContext, Promise<void>>()
  /**
   * The worklet module is loaded by the time a context starts: with the first meter it would
   * take the audio thread for a moment, and be heard as a drop.
   */
  const meterModule = (context: BaseAudioContext) => {
    let loaded = modules.get(context)
    if (!loaded) {
      loaded = addModule.call(context.audioWorklet, blobUrl(meterSource))
      modules.set(context, loaded)
    }
    return loaded
  }
  const measure = async (analyser: AnalyserNode, meter: Meter) => {
    const { context } = analyser
    await meterModule(context)
    // closed while it loaded
    if (loudness.get(analyser) !== meter) return
    meter.node = new NativeWorkletNode(context, 'wada-loudness', {
      numberOfOutputs: 0,
      // as it is heard: mono comes from both speakers
      channelCount: 2,
      channelCountMode: 'explicit',
      processorOptions: { interval: 0.1, shared: false },
    })
    const { port } = meter.node
    port.addEventListener('message', ({ data }) => {
      // the last one is of the time since the message before, see `vite.runtime.ts`
      const [, , , momentary, shortTerm, integrated, , , peak] = data[0] as Float32Array
      const last = meter.data
      meter.data = {
        momentary: momentary!,
        shortTerm: shortTerm!,
        integrated: integrated!,
        peak: last && !meter.seen ? Math.max(last.peak, peak!) : peak!,
        truePeak: Math.max(last?.truePeak ?? -Infinity, peak!),
      }
      meter.seen = false
    })
    port.start()
    nativeConnect.call(analyser, meter.node)
    meter.zero = createConstantSource.call(context)
    meter.zero.offset.value = 0
    nativeConnect.call(meter.zero, meter.node)
    nativeStart.call(meter.zero)
  }
  const loudnessOf = (analyser: AnalyserNode) => {
    let meter = loudness.get(analyser)
    if (!meter) {
      meter = {}
      loudness.set(analyser, meter)
      // without it the other pictures still work
      measure(analyser, meter).catch((error) => console.warn('no loudness meter', error))
    }
    meter.seen = true
    return meter.data
  }
  const unmeasure = (analyser: AnalyserNode, { node, zero }: Meter) => {
    loudness.delete(analyser)
    if (!node) return
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a port has none
    node.port.postMessage('end')
    nativeDisconnect.call(analyser, node)
    zero!.stop()
    nativeDisconnect.call(zero)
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
      const signal = { peak: peakOf(samples(tap)), value: 0 }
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
    const clipList = [...clips].map(([id, { name, state, clock }]) => ({
      id,
      name,
      state,
      // the clock makes events a little ahead of what is heard
      cycle: clock?.running ? Math.max(0, clock.cycle - clock.lookahead * clock.cps) : 0,
    }))
    return { ...status(), clips: clipList, notes: clipNotes.splice(0), nodes: all, scopes: found }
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
    for (const [analyser, meter] of loudness) unmeasure(analyser, meter)
    for (const element of playing) element.pause()
    playing.clear()
    global.speechSynthesis?.cancel()
    for (const { context } of contexts)
      if (context.state !== 'closed') void nativeClose.call(context).catch(() => {})
    for (const map of [nodes, edges, homes, latest, kept, meters, scopes, ears, pairs]) map.clear()
    for (const map of [instruments, voices, clips, voiced, firstCalled, files]) map.clear()
    clipNotes.length = 0
    reached.clear()
    for (const list of [contexts, errors, stack, changed, reads]) list.length = 0
    gated.clear()
    mix = { muted: [], soloed: [] }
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
    if (request.runtime) {
      const url = blobUrl(request.runtime)
      code = code.replace(RUNTIME_IMPORT, (_, before, quote) => `${before}${quote}${url}${quote}`)
    }
    loading = true
    await load(blobUrl(code)).catch(fail)
    loading = false
    return state()
  }

  const handle = async (request: Request) => {
    if (request.type === 'report') return state()
    if (request.type === 'reset') return reset()
    if (request.type === 'set') return set(request.key, request.param, request.value)
    if (request.type === 'setProp')
      return setProp(request.key, request.prop, request.value, request.keep)
    if (request.type === 'numbers') {
      for (const [id, value] of request.values) changed[id] = value
      // read just once: likely set up at the start, and not to be read again
      return request.values.map(([id]) => id).filter((id) => reads[id] === 1)
    }
    if (request.type === 'live') return live(request.scopes)
    if (request.type === 'mix') {
      mix = request.mix
      return reroute()
    }
    if (request.type === 'play') return play(request.name, request.args, request.silent)
    if (request.type === 'release') return release(request.voice)
    if (request.type === 'clip') return toggle(request.id, request.action)
    if (request.type === 'sink') return moveSink(request.device)
    if (request.type === 'resume') {
      // without a user gesture `resume` never settles, so don't wait for it
      for (const { context, retired } of contexts) if (!retired) void context.resume()
      // in a warm-up `resume` was replaced, and does nothing
      return
    }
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
