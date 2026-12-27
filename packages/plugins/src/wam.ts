// A parameter of a Web Audio Module as a parameter of Web Audio: one that a node can be connected to.
// A module's parameters are values that it is told (`setParameterValues`), not `AudioParam`s, so
// nothing can be connected to them. This is an `AudioParam` of a node of ours, which is read at
// a steady pace, and what it says is told to the module.
import type { Transport } from '@wada-wada/transport'

/** What of a module's node is used: all of its `WamNode`s have it. */
export interface WamTarget {
  context: BaseAudioContext
  getParameterInfo(): Promise<Record<string, WamParamInfo>>
  getParameterValues(
    normalized: boolean,
    ...ids: string[]
  ): Promise<Record<string, { value: number }>>
  setParameterValues(
    values: Record<string, { id: string; value: number; normalized: boolean }>,
  ): Promise<void>
}
interface WamParamInfo {
  minValue: number
  maxValue: number
  type?: string
}

export interface WamParamOptions {
  /** How many times a second the signal is read and told to the module. Default 100. */
  rate?: number
}

/**
 * An `AudioParam` that sets a parameter of a module: `lfo.connect(wamParam(node, 'speed'))`.
 *
 * As with any `AudioParam`, what comes in is added to the value of the param itself, and that is
 * the value that the module's parameter had when this was made; set `.value` to say another. The
 * sum is held to the range of the parameter, and made a whole number if the parameter is one
 * (`int`, `boolean`, `choice`).
 *
 * It is at the pace of `rate`, not of the audio: for a slow movement such as a tremolo or a sweep,
 * and not for a signal that makes a sound.
 */
export function wamParam(node: WamTarget, id: string, options: WamParamOptions = {}): AudioParam {
  const { context } = node
  const source = new ConstantSourceNode(context, { offset: 0 })
  const meter = new AnalyserNode(context, { fftSize: 32 })
  source.connect(meter)
  source.start()
  // where the app reads the graph, the two are a parameter of the module, and not nodes
  ;(globalThis as { __w?: { wamParam?: (...args: unknown[]) => void } }).__w?.wamParam?.(
    source,
    meter,
    node,
    id,
  )
  const samples = new Float32Array(meter.fftSize)
  let told: number | undefined

  void Promise.all([node.getParameterInfo(), node.getParameterValues(false, id)]).then(
    ([infos, values]) => {
      const info = infos[id]
      if (!info) throw new Error(`the module has no parameter "${id}"`)
      // what was set meanwhile is the value
      if (source.offset.value === 0) source.offset.value = values[id]?.value ?? 0
      told = source.offset.value
      const timer = setInterval(
        () => {
          if (context.state === 'closed') return clearInterval(timer)
          tell(info)
        },
        1000 / (options.rate ?? 100),
      )
    },
  )

  function tell(info: WamParamInfo) {
    meter.getFloatTimeDomainData(samples)
    let value = samples.at(-1)!
    value = Math.min(info.maxValue, Math.max(info.minValue, value))
    if (info.type && info.type !== 'float') value = Math.round(value)
    // nothing moves: nothing is told
    if (value === told || !Number.isFinite(value)) return
    told = value
    void node.setParameterValues({ [id]: { id, value, normalized: false } })
  }
  return source.offset
}

/**
 * Fetches the code of several Web Audio Modules at once, and gives back what each exports first (the class that makes it), in the order
 * of the URLs: `const [Reverb, Delay] = await preloadWam([urlA, urlB])`. A browser takes `import()` one after the other when a script
 * awaits each in turn, and these go together; what is fetched is kept, so a later `import()` of the same URL is not a second fetch.
 */
export async function preloadWam(urls: string[]): Promise<unknown[]> {
  const modules = await Promise.all(
    urls.map((url) => import(/* @vite-ignore */ url) as Promise<{ default?: unknown }>),
  )
  return modules.map((module) => module.default ?? module)
}

/** What of a module's node is told a transport: all of its `WamNode`s have it. */
export interface WamEventTarget {
  context: BaseAudioContext
  scheduleEvents(...events: { type: string; time: number; data: unknown }[]): void
}

/** What a module is told of a transport (`wam-transport` of the WAM spec): the bar, when it began, the tempo and the signature. */
function wamTransport(transport: Transport, at: number, time: number, beat: number) {
  const { bpm, signature, playing } = transport
  const bar = Math.max(0, Math.floor(beat / transport.barBeats + 1e-9))
  const into = beat - bar * transport.barBeats
  return {
    type: 'wam-transport',
    time: at,
    data: {
      currentBar: bar,
      // the time of the context at which the bar began: where the module takes its position from
      currentBarStarted: time - (into * 60) / bpm,
      tempo: bpm,
      timeSigNumerator: signature.beatsPerBar,
      timeSigDenominator: signature.beatUnit,
      playing,
    },
  }
}

/**
 * A module that follows a transport, as a plugin of Jig does with `{ transport }`: it is told (`wam-transport`) when the transport
 * plays, stops, jumps or changes its tempo or signature, and as each bar begins. Gives back what ends it.
 */
export function followWam(node: WamEventTarget, transport: Transport): () => void {
  // what was told last is told in its time: a bar is told ahead, and what the transport does meanwhile (a stop, a tempo) is told after
  // it, as a module takes the events in the order that they are in, and would else end with the older word
  let latest = 0
  const tell = (time: number, beat: number) => {
    const at = Math.max(time, latest)
    latest = at
    try {
      node.scheduleEvents(wamTransport(transport, at, time, beat))
    } catch {
      // a module that is not ready, or is gone, is not a reason for the transport to stop
    }
  }
  const stops = [
    transport.subscribe((state) => {
      const now = node.context.currentTime
      // when it plays from a time to come it is told then, and the position is where it starts
      const time = state.playing ? Math.max(now, state.time) : now
      tell(time, state.playing ? state.beat : transport.beatAt(now))
    }),
    transport.on('bar', (event) => tell(event.time, event.beat)),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
