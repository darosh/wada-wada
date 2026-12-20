/* oxlint-disable unicorn/consistent-function-scoping -- this is sent to the iframe as text with `frame`, so its helpers have to stay inside it */
// The taps that measure beside the graph: the left and right of a signal, the channels that reach
// a convolver, and the loudness. Sent to the iframe as source text and called there: it must not use
// anything declared outside of it (types are fine).

import type { Loudness } from '@wada-wada/graph'

/** What of the frame the taps use: the browser's own methods, as they were before patching. */
export interface TapEnv {
  NativeWorkletNode: typeof AudioWorkletNode
  nativeConnect: (...args: unknown[]) => unknown
  nativeDisconnect: (...args: unknown[]) => void
  nativeStart: AudioScheduledSourceNode['start']
  createGain: BaseAudioContext['createGain']
  createChannelSplitter: BaseAudioContext['createChannelSplitter']
  createAnalyser: BaseAudioContext['createAnalyser']
  createConstantSource: BaseAudioContext['createConstantSource']
  addModule: AudioWorklet['addModule']
  blobUrl: (source: string) => string
  /** The source of the loudness worklet, which the app sends with the run. */
  meterSource: () => string
}

export function taps({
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
  meterSource,
}: TapEnv) {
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
  /** A context keeps the worklet, also over runs. */
  const modules = new WeakMap<BaseAudioContext, Promise<void>>()
  /**
   * The worklet module is loaded by the time a context starts: with the first meter it would
   * take the audio thread for a moment, and be heard as a drop.
   */
  const meterModule = (context: BaseAudioContext) => {
    let loaded = modules.get(context)
    if (!loaded) {
      loaded = addModule.call(context.audioWorklet, blobUrl(meterSource()))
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

  return { pairs, pairOf, counters, count, loudness, loudnessOf, unmeasure, meterModule }
}
