// A parameter of a Web Audio Module as a parameter of Web Audio: one that a node can be connected to.
// A module's parameters are values that it is told (`setParameterValues`), not `AudioParam`s, so
// nothing can be connected to them. This is an `AudioParam` of a node of ours, which is read at
// a steady pace, and what it says is told to the module.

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
