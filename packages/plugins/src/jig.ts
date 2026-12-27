// A Jig (https://github.com/danja/jig-spec) is a plugin that is a URL: the profile at the URL says
// what it is made of, and it runs as an `AudioWorkletNode` whose parameters are real `AudioParam`s,
// so an LFO is connected to them like to any other. `loadJig` does what the contract of a host
// asks, in its order: the profile, what the plugin needs, the files with their digests checked,
// the processor registered, the node made, and `init` sent until it says `ready`.
//
// The node also answers as a Web Audio Module does (`getParameterInfo` and the others), which is
// what the app looks for to show its parameters and open its window.
import {
  CAPABILITIES,
  MIDI_EVENTS,
  MIDI_OUT,
  readProfile,
  type JigPort,
  type JigProfile,
} from './jig-profile.ts'
import type { Transport, TransportState } from '@wada-wada/transport'
import { decodeState, encodeState } from './jig-state.ts'

export type { JigPort, JigProfile } from './jig-profile.ts'

export interface JigOptions {
  /** Beats a minute that a plugin with a time in beats follows. Default 120. */
  tempo?: number
  /**
   * What the plugin follows in time: its tempo, signature, loop, and whether it plays and where it is. It is told at once, and at each change.
   * Without one the plugin goes at `tempo`, always playing, from the start.
   */
  transport?: Transport
  /** How long to wait for the plugin to say it is ready, in ms. Default 30000. */
  timeout?: number
  /**
   * What `getState()` of a node gave, to begin from: the values of the parameters, and the state of the processor, which a plugin
   * is given only as it starts (messaging.md 1.2: `init`). It is what the Save of the window writes in the call.
   */
  state?: JigState
}

/** The state of a node, as plain data that a document can hold. */
export interface JigState {
  /** The parameters, by symbol. */
  values?: Record<string, number>
  /** What the processor keeps, as `encodeState` wrote it. Left out for a plugin that has none. */
  state?: unknown
}

/** A MIDI message that a plugin sent, at a frame of the context. */
export interface JigMidiEvent {
  /** The time of the context, in seconds, that the plugin gave it. */
  time: number
  bytes: Uint8Array
}

export interface JigParameterInfo {
  id: string
  label: string
  type: 'float' | 'int' | 'boolean' | 'choice'
  defaultValue: number
  minValue: number
  maxValue: number
  choices?: string[]
  units?: string
}

/** What `loadJig` makes: the processor of the plugin as a node. */
export interface JigNode extends AudioWorkletNode {
  readonly profile: JigProfile
  /** A note at `time` (the time of the context, as of an `@instrument`); `release(time)` ends it. */
  note(
    time: number,
    midi: number,
    velocity?: number,
    channel?: number,
  ): { release(time: number): void }
  /** A MIDI message at `time`. */
  send(bytes: ArrayLike<number>, time?: number): void
  /** The tempo that the plugin is told, from now on. With a transport it is the transport's: it is set for all that follow it. */
  setTempo(bpm: number): void
  // as a Web Audio Module has them: the parameters as values that are asked and told
  getParameterInfo(): Promise<Record<string, JigParameterInfo>>
  getParameterValues(
    normalized?: boolean,
    ...ids: string[]
  ): Promise<Record<string, { id: string; value: number; normalized: boolean }>>
  setParameterValues(
    values: Record<string, { id?: string; value: number; normalized?: boolean }>,
  ): Promise<void>
  /** The parameters, and the state that the processor answers with (nothing for a plugin that keeps none). */
  getState(): Promise<JigState>
  /** The parameters. The state of the processor is only given when the node is made: see `JigOptions.state`. */
  setState(state: JigState): Promise<void>
  /**
   * What the plugin sends as MIDI (`jig:MidiOut`), as it does: the listener is given each message, in time, and is stopped by what
   * is returned.
   */
  onMidi(listener: (event: JigMidiEvent) => void): () => void
  /**
   * Sends what the plugin plays to another, or to a function: `melody.connectMidi(strings)`. The messages come a little after the
   * plugin made them, so they are put `delay` seconds later (default 0.05) to be on time, and not late. Returns what ends it.
   */
  connectMidi(
    target: JigNode | ((event: JigMidiEvent) => void),
    options?: { delay?: number },
  ): () => void
  module: {
    audioNode: JigNode
    descriptor: { name: string; identifier: string }
  }
  /** What a window for the plugin is made of: `@wada-wada/plugins-gui` makes it, and the plugin is all that it is given. */
  readonly gui: JigGuiHost
}

/** What a window of a plugin needs of it, that is not the node itself: its files, and the line to its processor. */
export interface JigGuiHost {
  /** A file of the plugin, from the place that the profile says, checked against the digest that it names. */
  file(url: string, integrity: string, what: string): Promise<Uint8Array>
  /** The place that a location of the profile is read from. */
  where(location: string): string
  /** Sends what an editor says to the processor (`plugin` of messaging.md). */
  toProcessor(payload: unknown): void
  /** What the processor says for the editors, until what is returned is called. */
  fromProcessor(listener: (payload: unknown) => void): () => void
}

type JigModule = JigNode['module']

/** The files of a plugin, with a hash that they are checked by before anything of them runs. */
export async function fetchVerified(
  fetcher: typeof fetch,
  url: string,
  integrity: string,
  what: string,
): Promise<Uint8Array> {
  const m = /^(sha256|sha384|sha512)-(.+)$/.exec(integrity)
  if (!m) throw new Error(`the ${what} has an integrity that is not read: ${integrity}`)
  const response = await fetcher(url)
  if (!response.ok) throw new Error(`the ${what} at ${url} gave ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  // a page that is not a secure context (`about:blank`, plain http) has no `crypto.subtle`: nothing is run unchecked
  if (!globalThis.crypto?.subtle)
    throw new Error(
      `the ${what} at ${url} cannot be checked: this page is not a secure context (https or localhost), so it has no crypto.subtle`,
    )
  const hash = new Uint8Array(
    await crypto.subtle.digest(`SHA-${m[1]!.slice(3)}`, bytes as BufferSource),
  )
  let text = ''
  for (const byte of hash) text += String.fromCharCode(byte)
  if (btoa(text) !== m[2])
    throw new Error(`the ${what} at ${url} is not what the profile says (its ${m[1]} differs)`)
  return bytes
}

/* eslint-disable unicorn/require-post-message-target-origin, unicorn/prefer-add-event-listener -- a MessagePort has no origin, and onmessage starts it */
/** The folder of a URL, with its last slash. */
export const directory = (url: string) => url.slice(0, url.lastIndexOf('/') + 1)

/** The location where the plugin is read from, when that is not where its profile says it is. */
export function rebase(location: string, canonical: string, retrieved: string): string {
  return location.startsWith(directory(canonical))
    ? directory(retrieved) + location.slice(directory(canonical).length)
    : location
}

/** How long a processor has to answer `stateRequest`. */
const STATE_TIMEOUT = 1500

/**
 * What a processor sent as `events` (messaging.md 1.4): `rows` is two numbers an event, the frame and the bytes packed as
 * `size * 2^24 + status * 2^16 + data1 * 2^8 + data2`. It is not trusted: a row that is not a MIDI message is dropped.
 */
export function midiOf(message: unknown, sampleRate: number): JigMidiEvent[] {
  const { count, rows } = (message ?? {}) as { count?: unknown; rows?: unknown }
  if (!(rows instanceof Float64Array) || typeof count !== 'number') return []
  const found: JigMidiEvent[] = []
  for (let i = 0; i < Math.min(count, rows.length / 2); i++) {
    const frame = rows[2 * i]!
    const packed = rows[2 * i + 1]!
    const size = Math.floor(packed / 0x1000000)
    const bytes = [(packed >> 16) & 0xff, (packed >> 8) & 0xff, packed & 0xff].slice(0, size)
    const rest = [(packed >> 16) & 0xff, (packed >> 8) & 0xff, packed & 0xff].slice(size)
    if (
      !Number.isFinite(frame) ||
      frame < 0 ||
      !Number.isInteger(packed) ||
      size < 1 ||
      size > 3 ||
      bytes[0]! < 0x80 ||
      bytes.slice(1).some((b) => b > 0x7f) ||
      rest.some((b) => b !== 0)
    )
      continue
    found.push({ time: frame / sampleRate, bytes: Uint8Array.from(bytes) })
  }
  return found
}

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

const registered = new WeakMap<BaseAudioContext, Set<string>>()

/** What is read from the place of a plugin: its profile, and its files with their digests checked. */
interface Fetched {
  profile: JigProfile
  retrieved: string
  processor: Uint8Array
  wasm?: Uint8Array
  assets: Record<string, Uint8Array>
}

/** What is being fetched or was, by the URL of the profile: a plugin that is loaded twice is read once. */
const fetching = new Map<string, Promise<Fetched>>()

async function fetchPlugin(fetcher: typeof fetch, url: string): Promise<Fetched> {
  const response = await fetcher(url, {
    headers: { Accept: 'text/turtle, application/ld+json;q=0.9' },
  })
  if (!response.ok) throw new Error(`the profile at ${url} gave ${response.status}`)
  const retrieved = response.url || url
  const profile = readProfile(await response.text(), retrieved)

  // before any code is fetched: what it needs that is not here
  const missing = profile.requires.filter((iri) => !CAPABILITIES.includes(iri))
  if (missing.length)
    throw new Error(`${profile.label} needs ${missing.join(', ')}, which is not here`)

  const where = (location: string) => rebase(location, profile.iri, retrieved)
  // all the files at once
  const [processor, wasm, ...files] = await Promise.all([
    fetchVerified(
      fetcher,
      where(profile.processor.location),
      profile.processor.integrity,
      'processor',
    ),
    profile.module
      ? fetchVerified(fetcher, where(profile.module.location), profile.module.integrity, 'module')
      : undefined,
    ...profile.assets.map((asset) =>
      fetchVerified(fetcher, where(asset.location), asset.integrity, `asset ${asset.key}`),
    ),
  ])
  const assets: Record<string, Uint8Array> = {}
  for (const [i, asset] of profile.assets.entries()) assets[asset.key] = files[i]!
  return { profile, retrieved, processor, wasm, assets }
}

/** Reads a plugin from the net, once, whoever asks for it first: the profile and then the files at once. */
function readPlugin(options: { fetch?: typeof fetch }, url: string): Promise<Fetched> {
  // another way to fetch is not one that is kept
  if (options.fetch) return fetchPlugin(options.fetch, url)
  const known = fetching.get(url)
  if (known) return known
  const started = fetchPlugin(globalThis.fetch.bind(globalThis), url)
  fetching.set(url, started)
  // one that failed is tried again by the next
  started.catch(() => fetching.delete(url))
  return started
}

/**
 * Starts reading plugins, so that the `loadJig` that follows finds them read: the plugins are fetched at the same time and
 * not one after the other. The ones that fail say so in their own `loadJig`.
 *
 *     preloadJig(['https://…/jigdelay/', 'https://…/jigverb/'])
 *     const delay = await loadJig(ctx, 'https://…/jigdelay/')
 */
export function preloadJig(urls: string | string[]): void {
  for (const url of [urls].flat()) readPlugin({}, url).catch(() => {})
}

/**
 * The plugin at `url`, as a node that is not yet connected.
 *
 *     const delay = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigdelay/')
 *     source.connect(delay).connect(ctx.destination)
 *     delay.parameters.get('feedback').value = 60
 */
export async function loadJig(
  context: BaseAudioContext,
  url: string,
  options: JigOptions & { fetch?: typeof fetch } = {},
): Promise<JigNode> {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis)
  const {
    profile,
    retrieved,
    processor,
    wasm: wasmBytes,
    assets: assetBytes,
  } = await readPlugin(options, url)
  const where = (location: string) => rebase(location, profile.iri, retrieved)
  // what is sent to the processor is given away, so a plugin loaded again has its own
  const wasm = wasmBytes?.slice()
  const assets: Record<string, ArrayBuffer> = {}
  for (const [key, bytes] of Object.entries(assetBytes)) assets[key] = bytes.slice().buffer

  // a name is registered once in a context
  const name = profile.processor.registeredName
  const names = registered.get(context) ?? new Set<string>()
  registered.set(context, names)
  if (!names.has(name)) {
    const code = URL.createObjectURL(new Blob([processor as BlobPart], { type: 'text/javascript' }))
    try {
      await context.audioWorklet.addModule(code)
    } finally {
      URL.revokeObjectURL(code)
    }
    names.add(name)
  }

  const Base = globalThis.AudioWorkletNode
  const driven = profile.audioInputs === 0 && profile.audioOutputs === 0
  const sampleRate = context.sampleRate
  const tempo = { bpm: options.tempo ?? 120, frame: 0, beat: 0 }

  const JigNodeClass = class JigNode extends Base {
    readonly profile = profile
    /** Whether it takes MIDI and whether it sends it: the app has ports for notes on it. */
    readonly midiPorts = {
      in: profile.requires.includes(MIDI_EVENTS),
      out: profile.requires.includes(MIDI_OUT),
    }
    readonly module: JigModule
    /** What the processor says for the editors that are open. */
    readonly relay = new Set<(payload: unknown) => void>()
    /** Who is told the MIDI that the plugin sends. */
    readonly midi = new Set<(event: JigMidiEvent) => void>()
    /** The answers that are waited for, by the token of the question. */
    readonly asked = new Map<string, (state: unknown) => void>()
    constructor() {
      super(context, name, {
        // Web Audio calls a node that nothing pulls never: one with no audio at all (a generator of MIDI) is given an input, and
        // silence to it (below), as other hosts do; the plugin does not read it.
        numberOfInputs: driven ? 1 : profile.audioInputs,
        numberOfOutputs: profile.audioOutputs,
        outputChannelCount: Array(profile.audioOutputs).fill(profile.outputChannels),
        processorOptions: {
          capabilities: CAPABILITIES,
          sampleRate,
          quantum: profile.renderQuantum,
        },
      })
      this.module = {
        audioNode: this as unknown as JigNode,
        descriptor: { name: profile.label, identifier: profile.iri },
      }
    }
    readonly gui: JigGuiHost = {
      file: (url, integrity, what) => fetchVerified(fetcher, url, integrity, what),
      where,
      toProcessor: (payload) => this.port.postMessage({ type: 'plugin', payload }),
      fromProcessor: (listener) => {
        this.relay.add(listener)
        return () => void this.relay.delete(listener)
      },
    }
    send(bytes: ArrayLike<number>, time = context.currentTime) {
      this.port.postMessage({
        type: 'events',
        events: [{ frame: Math.round(time * sampleRate), bytes: Uint8Array.from(bytes) }],
      })
    }
    note(time: number, midi: number, velocity = 0.7, channel = 0) {
      const key = Math.max(0, Math.min(127, Math.round(midi)))
      this.send([0x90 | channel, key, Math.max(1, Math.min(127, Math.round(velocity * 127)))], time)
      return {
        release: (when: number) => this.send([0x80 | channel, key, 0], Math.max(when, time)),
      }
    }
    setTempo(bpm: number) {
      if (options.transport) {
        options.transport.bpm = bpm
        return
      }
      const now = Math.round(context.currentTime * sampleRate)
      tempo.beat += ((now - tempo.frame) * tempo.bpm) / 60 / sampleRate
      tempo.frame = now
      tempo.bpm = bpm
      this.sendTempo()
    }
    /** What the transport that it follows says, as the plugin is told it (messaging.md 1.2). */
    sendTransport(state: TransportState) {
      this.port.postMessage({
        type: 'transport',
        playing: state.playing,
        frame: Math.round(state.time * sampleRate),
        beat: state.beat,
        beatsPerFrame: state.bpm / 60 / sampleRate,
        tempo: state.bpm,
        timeSignature: { ...state.signature },
        loop: state.loop ? { start: state.loop.from, end: state.loop.to } : null,
      })
    }
    sendTempo() {
      if (options.transport) return this.sendTransport(options.transport.state())
      this.port.postMessage({
        type: 'transport',
        playing: true,
        frame: tempo.frame,
        beat: tempo.beat,
        beatsPerFrame: tempo.bpm / 60 / sampleRate,
        tempo: tempo.bpm,
        timeSignature: { beatsPerBar: 4, beatUnit: 4 },
      })
    }

    async getParameterInfo() {
      return Object.fromEntries(profile.ports.map((port) => [port.symbol, infoOf(port)]))
    }
    async getParameterValues(_normalized = false, ...ids: string[]) {
      const values: Record<string, { id: string; value: number; normalized: boolean }> = {}
      for (const port of profile.ports) {
        const param = this.parameters.get(port.symbol)
        if (param && (!ids.length || ids.includes(port.symbol)))
          values[port.symbol] = { id: port.symbol, value: param.value, normalized: false }
      }
      return values
    }
    async setParameterValues(values: Record<string, { value: number }>) {
      for (const [id, { value }] of Object.entries(values)) {
        const port = profile.ports.find((p) => p.symbol === id)
        const param = this.parameters.get(id)
        if (!port || !param || !Number.isFinite(value)) continue
        const whole = port.type === 'float' ? value : Math.round(value)
        param.value = Math.min(port.max, Math.max(port.min, whole))
      }
    }
    /** The state of the processor, which it answers or does not in a time. Nothing for a plugin that says it keeps none. */
    askState(): Promise<unknown> {
      if (profile.stateless) return Promise.resolve(undefined)
      const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`
      return new Promise((resolve) => {
        const done = (state: unknown) => {
          clearTimeout(timer)
          this.asked.delete(token)
          resolve(state)
        }
        const timer = setTimeout(() => done(undefined), STATE_TIMEOUT)
        this.asked.set(token, done)
        this.port.postMessage({ type: 'stateRequest', token })
      })
    }
    async getState(): Promise<JigState> {
      const values: Record<string, number> = {}
      for (const [id, { value }] of Object.entries(await this.getParameterValues()))
        values[id] = value
      const state = await this.askState()
      return {
        values,
        ...(state === undefined || state === null ? {} : { state: encodeState(state) }),
      }
    }
    async setState(state: JigState) {
      await this.setParameterValues(
        Object.fromEntries(
          Object.entries(state.values ?? {}).map(([id, value]) => [id, { value }]),
        ),
      )
    }
    onMidi(listener: (event: JigMidiEvent) => void) {
      this.midi.add(listener)
      return () => void this.midi.delete(listener)
    }
    connectMidi(target: JigNode | ((event: JigMidiEvent) => void), { delay = 0.05 } = {}) {
      const stop = this.onMidi(
        typeof target === 'function'
          ? (event) => target({ ...event, time: event.time + delay })
          : (event) => target.send(event.bytes, event.time + delay),
      )
      // a cable of notes in the graph that the app shows, with the line of the code that made it
      const hook = (globalThis as { __w?: Record<string, ((...a: unknown[]) => void) | undefined> })
        .__w
      if (typeof target !== 'function') hook?.midiCable?.(this, target)
      return () => {
        stop()
        if (typeof target !== 'function') hook?.midiCut?.(this, target)
      }
    }
  }

  const node = new JigNodeClass() as unknown as JigNode
  if (driven) {
    const silence = new ConstantSourceNode(context, { offset: 0 })
    silence.connect(node)
    silence.start()
    // not a node of the graph that the app shows
    ;(globalThis as { __w?: { helper?: (node: AudioNode) => void } }).__w?.helper?.(silence)
  }
  const owner = node as unknown as InstanceType<typeof JigNodeClass>
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `${profile.label} did not say it was ready in ${(options.timeout ?? 30000) / 1000} s`,
          ),
        ),
      options.timeout ?? 30000,
    )
    node.port.onmessage = (event) => {
      const message = event.data
      if (message?.type === 'ready') {
        clearTimeout(timer)
        // after that the processor is heard for its editors, and for nothing else here
        node.port.onmessage = (later) => {
          const message = later.data
          if (message?.type === 'plugin')
            for (const listener of owner.relay) listener(message.payload)
          else if (message?.type === 'state') owner.asked.get(message.token)?.(message.state)
          else if (message?.type === 'events' && owner.midi.size)
            for (const event of midiOf(message, sampleRate))
              for (const listener of owner.midi) listener(event)
        }
        resolve()
      } else if (message?.type === 'error' && message.fatal !== false) {
        clearTimeout(timer)
        node.port.onmessage = null
        reject(new Error(`${profile.label}: ${message.phase}: ${message.message}`))
      }
    }
    const buffer = wasm?.slice().buffer
    const restored =
      options.state?.state === undefined ? undefined : decodeState(options.state.state)
    node.port.postMessage(
      {
        type: 'init',
        module: buffer,
        assets,
        capabilities: CAPABILITIES,
        sampleRate,
        quantum: profile.renderQuantum,
        ...(restored === undefined ? {} : { state: restored }),
      },
      [...(buffer ? [buffer] : []), ...Object.values(assets)],
    )
  })
  owner.sendTempo()
  // it is told what the transport does from now on, as long as the node is there: the transport does not keep it from going
  if (options.transport) {
    const ref = new WeakRef(owner)
    // the first call is while the node is there, which is when `off` has not been given yet and is not wanted
    const off: () => void = options.transport.subscribe((state) => {
      const found = ref.deref()
      if (found) found.sendTransport(state)
      else off()
    })
  }
  if (options.state) await owner.setState(options.state)
  return node
}

const infoOf = (port: JigPort): JigParameterInfo => ({
  id: port.symbol,
  label: port.name,
  type: port.type,
  defaultValue: port.default,
  minValue: port.min,
  maxValue: port.max,
  ...(port.choices ? { choices: port.choices } : {}),
  ...(port.units ? { units: port.units } : {}),
})
