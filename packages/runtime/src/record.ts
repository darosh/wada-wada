// `recorder` takes what a node plays, as PCM, in takes that start and end on exact frames of the audio clock, and hands each to a
// sink. See docs/superpowers/specs/2026-12-31-script-recording-design.md.

/** What a take is, as it is handed to a sink: stereo PCM, the two channels interleaved in the blocks. */
export interface Taken {
  name: string
  rate: number
  /** The frame of the context that the take began on. */
  firstFrame: number
  frames: number
  seconds: number
  blocks: Float32Array[]
}

/** `node` is the worklet node of the recorder, which the page can show and tell apart from others. */
export type Sink = (taken: Taken, node: AudioNode) => void | Promise<void>

/** What a take needs of a `Clock` to begin and end on its cycles. */
export interface CycleClock {
  readonly running: boolean
  /** The cycle at the next window to be made: the next whole cycle is the one that a clip started now begins on. */
  readonly cycle: number
  timeOfCycle(cycle: number): number
}

export interface TakeOptions {
  /** The time of the audio clock that it begins at. Default: as soon as the worklet has the request. */
  at?: number
  /** How long it is. Default: until `stop()`. */
  seconds?: number
  /** The take rises from silence over this many seconds, and falls to it over the last ones. Default 0: the take is as it was heard. */
  fadeIn?: number
  fadeOut?: number
  /**
   * Begins on a cycle of this clock instead of at a time: the next whole cycle, which is where a clip that is started now begins, or
   * `cycle`. With `cycles` it ends after that many, at the tempo that the clock has now. Not with `at` or `seconds`.
   */
  clock?: CycleClock
  cycle?: number
  cycles?: number
}

/** The `at` and the `seconds` of a take that is of the cycles of a clock. */
function onCycles({ at, seconds, clock, cycle, cycles }: TakeOptions) {
  if (!clock) {
    if (cycle !== undefined || cycles !== undefined) throw new RangeError('cycles need a clock')
    return { at, seconds }
  }
  if (at !== undefined || seconds !== undefined)
    throw new RangeError('a take is of the cycles of a clock or of seconds, not both')
  if (cycles !== undefined && !(Number.isFinite(cycles) && cycles > 0))
    throw new RangeError(`a take lasts more than 0 cycles, not ${cycles}`)
  if (!clock.running) throw new Error('the clock does not run: start a clip on it first')
  const from = cycle ?? Math.ceil(clock.cycle - 1e-9)
  const begin = clock.timeOfCycle(from)
  if (!Number.isFinite(begin)) throw new Error('the clock has no time for that cycle yet')
  return {
    at: begin,
    seconds: cycles === undefined ? undefined : clock.timeOfCycle(from + cycles) - begin,
  }
}

const SOURCE = `registerProcessor('wada-take', class extends AudioWorkletProcessor {
  constructor() {
    super()
    this.takes = new Map()
    this.port.onmessage = ({ data }) => {
      if (data.start) this.takes.set(data.id, { from: data.from, frames: data.frames, got: 0, first: -1, buffer: new Float32Array(8192), count: 0 })
      else this.finish(data.id)
    }
  }
  finish(id) {
    const take = this.takes.get(id)
    if (!take) return
    this.takes.delete(id)
    this.port.postMessage({ id, done: true, first: take.first, frames: take.got, data: take.buffer.slice(0, take.count) })
  }
  process(inputs) {
    const [left, right] = inputs[0]
    for (const [id, take] of this.takes) {
      const skip = take.from === null ? 0 : Math.max(0, take.from - currentFrame)
      if (skip >= 128) continue
      const n = Math.min(128 - skip, take.frames === null ? 128 : take.frames - take.got)
      if (take.first < 0) take.first = currentFrame + skip
      for (let i = skip; i < skip + n; i++) {
        // a take that begins inside a block does not fill the buffer at a block's end: check at each frame
        if (take.count === take.buffer.length) {
          this.port.postMessage({ id, data: take.buffer }, [take.buffer.buffer])
          take.buffer = new Float32Array(8192)
          take.count = 0
        }
        take.buffer[take.count++] = left ? left[i] : 0
        take.buffer[take.count++] = right ? right[i] : left ? left[i] : 0
      }
      take.got += n
      if (take.frames !== null && take.got >= take.frames) this.finish(id)
    }
    return true
  }
})`

const modules = new WeakMap<BaseAudioContext, Promise<void>>()

/** The frames of a quantum: a message to the worklet of an offline render is delivered at a stop, and a take that asks for none begins one quantum on. */
const QUANTUM = 128

/** A WAV file of the take: 32 bit float, as it was heard, nothing lost. */
export function wavOf({ blocks, rate }: Pick<Taken, 'blocks' | 'rate'>): Blob {
  const samples = blocks.reduce((sum, block) => sum + block.length, 0)
  const header = new DataView(new ArrayBuffer(44))
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) header.setUint8(at + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  header.setUint32(4, 36 + samples * 4, true)
  text(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 3, true) // IEEE float
  header.setUint16(22, 2, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * 8, true)
  header.setUint16(32, 8, true)
  header.setUint16(34, 32, true)
  text(36, 'data')
  header.setUint32(40, samples * 4, true)
  return new Blob([header, ...(blocks as Float32Array<ArrayBuffer>[])], { type: 'audio/wav' })
}

/** The sink of a page of its own: the file is downloaded. */
export function download({ name, ...taken }: Taken) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(wavOf(taken))
  link.download = `${name}.wav`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t)

/** The take with its start and its end faded, in place: the ramps are eased, and never longer than the take. */
export function fade(
  blocks: readonly Float32Array[],
  rate: number,
  frames: number,
  seconds: { in?: number; out?: number },
) {
  const rise = Math.min(frames, Math.round((seconds.in ?? 0) * rate))
  const fall = Math.min(frames, Math.round((seconds.out ?? 0) * rate))
  if (!rise && !fall) return
  let frame = 0
  for (const block of blocks)
    for (let i = 0; i < block.length; i += 2, frame++) {
      let gain = 1
      if (frame < rise) gain *= ease(frame / rise)
      if (frame >= frames - fall) gain *= ease((frames - 1 - frame) / fall)
      block[i] *= gain
      block[i + 1] *= gain
    }
}

declare global {
  /** Where a take goes when the page that holds the code takes them (the app sets it). */
  // oxlint-disable-next-line no-var
  var __wadaSink: Sink | undefined
  /** Whether the page lets takes be made: a recorder that is off makes no take, and a take that is asked for is over at once. */
  // oxlint-disable-next-line no-var
  var __wadaRecording: boolean | undefined
  /** The place in the code that is running, as the page numbers it: asked when a recorder is called, to tell recorders apart. */
  // oxlint-disable-next-line no-var
  var __wadaCaller: (() => number | undefined) | undefined
  /** Told that the node of a recorder is made for that place (and, with none, that it is made). */
  // oxlint-disable-next-line no-var
  var __wadaMaking: ((place?: number) => void) | undefined
  /** Told once when a recorder makes its node, so that the page can show it and control it. */
  // oxlint-disable-next-line no-var
  var __wadaRecorder: ((node: AudioNode, control: Recorder) => void) | undefined
  /**
   * Set by an offline render, which steps the context: told when a recorder of that context is made (its promise is of the node being
   * ready, and the render waits for it) and when a take was asked of its worklet (the render stops again one quantum on, which is
   * where the message is delivered).
   */
  // oxlint-disable-next-line no-var
  var __wadaOffline:
    | {
        ready(context: BaseAudioContext, ready: Promise<unknown>): void
        /** A take was asked of the worklet, to end on frame `end` and to be saved when `saved` settles. */
        posted(context: BaseAudioContext, end: number, saved: Promise<unknown>): void
      }
    | undefined
}

export class Take {
  readonly name: string
  /** The take as it was heard, when it has ended. */
  readonly done: Promise<Taken>
  #end: () => void
  constructor(name: string, done: Promise<Taken>, end: () => void) {
    this.name = name
    this.done = done
    this.#end = end
  }
  #ended = false
  /** Ends it where the worklet is now. Again, it gives the same take. */
  stop() {
    if (!this.#ended) this.#end()
    this.#ended = true
    return this.done
  }
}

export interface Recorder {
  /** The names of the takes that are on. */
  readonly open: readonly string[]
  /** Ends every take that is on, and gives them when they are saved. */
  stopAll(): Promise<Taken[]>
  /** Starts a take; it is saved to the sink when it ends. Takes can overlap. */
  start(name: string, options?: TakeOptions): Take
  /** A take of `seconds` or of `cycles` of a clock, saved when it ends. */
  record(
    name: string,
    options: TakeOptions & ({ seconds: number } | { cycles: number }),
  ): Promise<Taken>
  dispose(): void
}

/**
 * Takes what `from` plays. A sink, by the page that holds the code (`globalThis.__wadaSink`, as the app sets it) or the call, gets each
 * take that ends; with none the take is downloaded.
 */
export function recorder(
  context: BaseAudioContext,
  from: AudioNode,
  options: { sink?: Sink } = {},
): Recorder {
  const place = globalThis.__wadaCaller?.()
  const sink = () => options.sink ?? globalThis.__wadaSink ?? download
  let node: AudioWorkletNode | undefined
  // the node is made after the module is loaded, when the recorder exists
  const made: { api?: Recorder } = {}
  const ready = (async () => {
    let loaded = modules.get(context)
    if (!loaded) {
      const url = URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }))
      loaded = context.audioWorklet.addModule(url)
      modules.set(context, loaded)
    }
    await loaded
    globalThis.__wadaMaking?.(place)
    try {
      node = new AudioWorkletNode(context, 'wada-take', {
        numberOfOutputs: 0,
        channelCount: 2,
        channelCountMode: 'explicit',
      })
    } finally {
      globalThis.__wadaMaking?.()
    }
    node.port.start()
    from.connect(node)
    globalThis.__wadaRecorder?.(node, made.api!)
    return node
  })()
  globalThis.__wadaOffline?.ready(context, ready)
  // a context that is closed before the module is there, or a page that refuses it: said once, and no take comes of it
  ready.catch((error) => console.error('the recorder could not start', error))
  const use = (job: (worklet: AudioWorkletNode) => void) => void ready.then(job, () => undefined)
  const open = new Map<
    number,
    { blocks: Float32Array[]; finish: (taken: Taken) => void; name: string }
  >()
  let next = 0
  const live = new Set<Take>()
  use((worklet) => {
    worklet.port.addEventListener('message', ({ data }) => {
      const take = open.get(data.id)
      if (!take) return
      take.blocks.push(data.data)
      if (!data.done) return
      open.delete(data.id)
      const frames = data.frames as number
      take.finish({
        name: take.name,
        rate: context.sampleRate,
        firstFrame: data.first,
        frames,
        seconds: frames / context.sampleRate,
        blocks: take.blocks,
      })
    })
  })
  const api: Recorder = {
    get open() {
      return [...open.values()].map((take) => take.name)
    },
    start(name, options = {}) {
      const { at, seconds } = onCycles(options)
      const offline =
        typeof OfflineAudioContext !== 'undefined' && context instanceof OfflineAudioContext
      // nothing would end it: a render has no one to click
      if (offline && seconds === undefined)
        throw new RangeError('a take of an offline render needs a length: seconds or cycles')
      const { fadeIn = 0, fadeOut = 0 } = options
      for (const length of [fadeIn, fadeOut])
        if (!(Number.isFinite(length) && length >= 0))
          throw new RangeError(`a fade lasts 0 seconds or more, not ${length}`)
      if (globalThis.__wadaRecording === false) {
        // switched off by the page: nothing is taken, nothing is saved
        const none: Taken = {
          name,
          rate: context.sampleRate,
          firstFrame: 0,
          frames: 0,
          seconds: 0,
          blocks: [],
        }
        return new Take(name, Promise.resolve(none), () => {})
      }
      if (seconds !== undefined && !(Number.isFinite(seconds) && seconds > 0))
        throw new RangeError(`a take lasts more than 0 seconds, not ${seconds}`)
      if (at !== undefined && !(Number.isFinite(at) && at >= 0))
        throw new RangeError(`a take begins at 0 seconds or later, not ${at}`)
      const id = ++next
      let finish!: (taken: Taken) => void
      const done = new Promise<Taken>((resolve) => (finish = resolve))
      open.set(id, { blocks: [], finish, name })
      // a port has no target origin
      /* oxlint-disable unicorn/require-post-message-target-origin */
      // a render is stepped, so a take begins on a frame that is told, never "when the worklet gets it"
      const from = offline
        ? at === undefined
          ? Math.round(context.currentTime * context.sampleRate) + QUANTUM
          : Math.round(at * context.sampleRate)
        : at === undefined
          ? null
          : Math.round(at * context.sampleRate)
      use((worklet) => {
        worklet.port.postMessage({
          start: true,
          id,
          from,
          frames: seconds === undefined ? null : Math.round(seconds * context.sampleRate),
        })
        if (seconds !== undefined)
          globalThis.__wadaOffline?.posted(
            context,
            (from ?? 0) + Math.round(seconds * context.sampleRate),
            saved,
          )
      })
      const saved = done.then(async (taken) => {
        fade(taken.blocks, taken.rate, taken.frames, { in: fadeIn, out: fadeOut })
        try {
          await sink()(taken, node!)
        } catch (error) {
          // one take that cannot be saved does not stop the others
          console.error(`the take "${name}" was not saved`, error)
        }
        return taken
      })
      const take = new Take(name, saved, () => use((worklet) => worklet.port.postMessage({ id })))
      /* oxlint-enable unicorn/require-post-message-target-origin */
      live.add(take)
      void saved.then(() => live.delete(take))
      return take
    },
    stopAll: () => Promise.all([...live].map((take) => take.stop())),
    record(name, options) {
      return this.start(name, options).done
    },
    dispose() {
      if (node) from.disconnect(node)
    },
  }
  made.api = api
  return api
}
