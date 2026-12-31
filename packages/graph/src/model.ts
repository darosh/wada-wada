/** A piece of the document. Offsets and lines count from the start of the whole file. */
export interface SourceRange {
  file: string
  start: number
  end: number
  line: number
}

export interface SourceLiteral {
  start: number
  end: number
  value: unknown
}

/** A call, construction or assignment in the source. */
export interface SourceSite extends SourceRange {
  kind: 'call' | 'new' | 'assign' | 'declare'
  /** Variable the result goes into, if any. */
  variable?: string
  /** Enclosing function, if any. */
  fn?: string
  /** Literal arguments, or the literals on the right of an assignment. */
  literals: SourceLiteral[]
}

/** What the values of a parameter of a Web Audio Module are: `int`, `boolean` and `choice` are whole numbers. */
export type ParamType = 'float' | 'int' | 'boolean' | 'choice'

/** Kinds of connection between nodes, see doc/concept/graph-model.md. */
export type EdgeKind = 'audio' | 'modulation' | 'event' | 'tip' | 'control'

export interface ParamUse {
  /** How often each method, or `value`, was used. */
  calls: Record<string, number>
  sources: SourceSite[]
}

/** One level of a library object, such as `lfcf`, a `LowpassCombFilter`. */
export interface GroupStep {
  name: string
  type: string
}

/** Node types that are not Web Audio nodes: what plays notes, and what sends them. */
export const eventTypes = [
  'Instrument',
  'Clip',
  'Transport',
  'Keyboard',
  'Pad',
  'MidiIn',
  'MidiOut',
  'MidiMonitor',
  'Tip',
  'Info',
  'Slider',
] as const
export type EventType = (typeof eventTypes)[number]
export const isEventNode = (node: { type: string }) =>
  (eventTypes as readonly string[]).includes(node.type)

/** What a node of an event type adds to a plain node. */
export type EventInfo =
  | {
      kind: 'instrument'
      /** The name of the function. */
      name: string
      pitch?: 'midi' | 'hz'
      /** A note lasts until it is released. */
      gate: boolean
      description: string
    }
  | {
      kind: 'clip'
      /** What `ClipLive.name` is: the `name` option, or else the pattern. */
      name: string
      pattern?: string
      /** It starts by itself when the code runs: the `autostart` option, on unless `false`. */
      autostart: boolean
    }
  /** A transport: the `const` that `createTransport` is called for. `bpm` and `signature` are what the code says, when it is a plain number. */
  | { kind: 'transport'; name: string; bpm?: number; signature?: [number, number] }
  /** A keyboard reaches `range` semitones up from the MIDI note `pitch`. `thru`: it passes on the notes it is sent. */
  | { kind: 'keyboard'; pitch: number; range: number; thru: boolean }
  /** A pad plays one note: `pitch` is a MIDI number. `thru` as for a keyboard. */
  | { kind: 'pad'; pitch: number; thru: boolean }
  /** A MIDI input plays what the devices send. `channel` is 0 for all of them, and `device` is empty for all devices. */
  | { kind: 'midi'; channel: number; device: string }
  /** A MIDI output sends the notes it gets to a device: `channel` is 1 to 16, `device` empty for all. */
  | { kind: 'midiOut'; channel: number; device: string }
  /** A MIDI monitor shows the notes sent to it, as they come. */
  | { kind: 'monitor'; mode: 'roll' | 'info' }
  /** A tip says its text. It sends and takes nothing. */
  | { kind: 'tip'; text: string }
  /** An info says what a tagged `console.info` said last. It sends and takes nothing. */
  | { kind: 'info'; text: string }
  /**
   * A slider. A Parameter slider controls the parameter `param` of the node `to`; a
   * Variable slider the `const` `variable`, whose number is `value`.
   */
  | {
      kind: 'slider'
      min: number
      max: number
      step: number
      to?: string
      param?: string
      variable?: string
      value?: number
    }

/** A node is a creation site in the source, not a live Web Audio instance. */
export interface GraphNode {
  /** Name based, so it survives edits elsewhere in the file. */
  id: string
  /** The sandbox's handle for it, only meaningful during one run. */
  key: string
  type: string
  /**
   * For a class of the code: its classes, its own first, down to the first of the browser, such
   * as `AbuelaNode, WamNode, AudioWorkletNode`. Not there for a browser class.
   */
  bases?: string[]
  /** A Web Audio Module, which has parameters of its own and may have a GUI. */
  wam?: boolean
  /**
   * A plugin that takes MIDI, and one that sends it: it has a port for notes, as a keyboard has, besides those for sound.
   */
  midi?: { in: boolean; out: boolean }
  /** Where it is created. For a destination, where its context is created. */
  source?: SourceSite
  /** The library objects it is part of, outermost first, such as a synth. */
  group?: GroupStep[]
  /**
   * The calls that led to the function that makes it, outermost first, for setup code. A
   * function called from two places makes two nodes with one source, told apart by this.
   */
  via?: SourceSite[]
  /**
   * For a class of the code that extends a node, such as `class Tremolo extends GainNode`: the
   * nodes that its constructor made, as ids, and those made by the constructors of those.
   */
  members?: string[]
  /** For a node made inside such a constructor: the id of the node that it is a part of. */
  within?: string
  instances: { created: number; alive: number; started: number; ended: number }
  /** How many inputs and outputs it has. Unknown counts allow a connection. */
  inputs?: number
  outputs?: number
  params: Record<string, ParamUse>
  /** Properties set on the node, such as `type` or `curve`. */
  props: Record<string, SourceSite[]>
  /** For an instrument, a sequence or a keyboard, which are made from the document. */
  event?: EventInfo
  /** For an analyser of the code: how the `@wada` block says it shows what it hears. */
  shows?: 'wave' | 'spectrum'
}

export interface GraphEdge {
  id: string
  from: string
  to: string
  kind: EdgeKind
  /** Target parameter of a modulation edge. */
  param?: string
  /** The ports of a cable that does not use the first, of sound: `out:note` and `in:note` of a plugin. */
  outPort?: string
  inPort?: string
  output: number
  input: number
  /** Every `connect` that made this edge. */
  sources: SourceSite[]
  /** Connections between instances: existing now, and ever made. */
  live: number
  total: number
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export const emptyGraph = (): Graph => ({ nodes: [], edges: [] })

/**
 * A property of a node. Data, such as a buffer, a curve or a custom waveform, has
 * no `value`: only its type and size, to be shown and not edited.
 */
export type Setting = { value: Primitive; data?: undefined } | { value?: undefined; data: string }

export type Primitive = string | number | boolean

/** What changes while the code plays. Not part of the graph, so views can update it cheaply. */
export interface NodeLive {
  created: number
  started: number
  ended: number
  /**
   * Parameters of the newest instance. A parameter with a connected modulator
   * reports only its own value, without what comes in over the cable.
   */
  params: Record<
    string,
    {
      value: number
      default: number
      min?: number
      max?: number
      /** Of a parameter of a Web Audio Module: what its values are, as it says (`float` if it does not). */
      type?: ParamType
      /** For a `choice`, the name of each value, by its number. */
      choices?: string[]
      units?: string
    }
  >
  /** Properties of the newest instance, such as `type` or `curve`. */
  settings: Record<string, Setting>
  /** The output right now. Only measured for nodes with a single instance. */
  signal?: { peak: number; value: number }
  /** For a sequence: the clip of the runtime that it stands for. */
  clip?: {
    id: number
    state: 'stopped' | 'queued' | 'playing' | 'stopping'
    /** Where its clock is, in cycles, as it is heard. */
    cycle: number
  }
  /** For a transport: what the one of the code is doing now. */
  transport?: {
    /** What the sandbox calls it, for `transport()`. */
    id: number
    playing: boolean
    /** A start that is waited for (at a time, or with another transport) is on its way. */
    starting: boolean
    bpm: number
    signature: [number, number]
    /** From 1. */
    bar: number
    beatInBar: number
  }
  /** For a destination: what the output runs at. */
  output?: OutputInfo
  /** For a source of an audio input: what it takes in. */
  input?: InputInfo
  /** For a source of a media element: how the element plays. */
  media?: MediaInfo
  /** For a destination of a stream: what the stream is. */
  streamOut?: StreamOutInfo
  /** For a recorder of the runtime: the takes that are on. */
  recorder?: RecorderInfo
  /** For a destination: how the engine is doing. */
  engine?: EngineStats
  /**
   * For an analyser, what the newest instance hears: the wave, -1 to 1, and the
   * spectrum, 0 to 1 between its decibels, over frequencies on a logarithmic axis.
   */
  analysis?: { wave: number[]; spectrum: number[] }
  /** For an oscillator with a periodic wave: one cycle of it, -1 to 1. */
  cycle?: number[]
  /** For a source of a buffer: the peak of each part of it, in order. */
  peaks?: number[]
  /** For a convolver: the channels that it takes in, and those of its response. 0 is none. */
  channels?: { input: number; buffer: number }
  /** For an IIR filter: the coefficients that it was made with, and the rate it runs at. */
  coefficients?: { feedforward: number[]; feedback: number[]; sampleRate: number }
  /** For a wave shaper with a curve: 64 points of it, -1 to 1, from input -1 to 1. */
  curve?: number[]
}

/** Latencies are in seconds. */
/**
 * How the audio engine is doing, as the destination tells it. Counts are what the page has
 * made: the browser does not tell how many nodes it holds, and let go of a node after the
 * page has, so these are an upper bound.
 */
export interface EngineStats {
  /** Nodes that the code made. */
  created: number
  /** Of them, those not yet collected. */
  held: number
  /** Connections of the code that are not disconnected. */
  connections: number
  /** Nodes of the app, one in each connection that mute and solo go through. */
  gates: number
  /** Nodes of the app that measure: for the output, for meters, scopes and loudness. */
  taps: number
  /** Seconds that the audio clock was behind real time at most in the last ten seconds, since it was first seen running. */
  lag: number
  /** The longest stop of the audio clock in the last ten seconds, in ms. */
  stall: number
}

/** How the element of a media element source plays: all of it as the element tells. */
export interface MediaInfo {
  state: 'playing' | 'paused' | 'ended' | 'loading'
  /** Seconds. */
  position: number
  /** Seconds, 0 for a stream, which has no end. */
  duration: number
  playbackRate: number
  loop: boolean
  /** The file of the element, or `stream` for a stream, `''` for none. */
  name: string
}

/** What a stream out is made of, as the browser tells. */
export interface StreamOutInfo {
  sampleRate: number
  channels: number
  tracks: number
  /** The tracks have not ended. */
  live: boolean
  /** The stream is being recorded, to a file that stopping gives. */
  recording?: boolean
}

/** What a recorder of the runtime is doing, as it tells. */
export interface RecorderInfo {
  /** The names of the takes that are on. */
  open: string[]
  /** The page asks for a take to start or end: the take of the node is on while this is set. */
  recording?: boolean
}

/** What the stream of an audio input runs at, as its track tells: a browser leaves out what it does not know. */
export interface InputInfo {
  /** The rate of the context, which the stream is resampled to. */
  sampleRate: number
  baseLatency: number
  /** 0 where the browser does not tell. */
  inputLatency: number
  channels: number
  /** The name of the device that the stream comes from, `''` where the browser does not tell. */
  device: string
  /** Which call for an input of the code made the stream, from 0: the n-th `getUserMedia` of the run. */
  call?: number
}

export interface OutputInfo {
  sampleRate: number
  baseLatency: number
  /** 0 where the browser does not tell. */
  outputLatency: number
  channels: number
  maxChannels: number
  /** The name of the output device that the page chose, `''` for the default one. */
  device?: string
  /** Where the browser lets a context choose its device. */
  sinkable?: boolean
  /** Nothing is sent to the output: it was made to be measured only. */
  silent?: boolean
}

/**
 * How loud a node output is. Loudness by ITU-R BS.1770, in LUFS over 400 ms, over 3 s and
 * over all of the time it was measured; true peaks in dBTP, since the last look and the
 * highest since it was measured. -144 or less is silence, or not yet known.
 */
export interface Loudness {
  momentary: number
  shortTerm: number
  integrated: number
  peak: number
  truePeak: number
}

/** Samples of one node output, for scopes. */
export interface ScopeData {
  wave: Float32Array
  /** Magnitude per frequency bin, 0..255. */
  spectrum: Uint8Array
  sampleRate: number
  /** The two channels, when asked for. */
  left?: Float32Array
  right?: Float32Array
  /** When asked for, from a moment after the first ask. */
  loudness?: Loudness
}
