// Messages between the app and the sandbox iframe, over a MessageChannel.
import type { Mix, NodeLive, Primitive, Report, ScopeData } from '@wada-wada/graph'
import type { LibrarySource } from './library-registry.ts'

/** What a host tells a library that makes windows of the module that it makes one for. */
export interface GuiHostLike {
  key: string
  /** The GUI that the module made itself, when it has one. */
  own?: HTMLElement
  /** What the module says its parameters are: nothing for one that is made of ports of its own. */
  params: Record<string, unknown>
  setParam(id: string, value: number): void
}
export interface GuiWindowLike {
  element: HTMLElement
  /** Told what the module says a value is, as it changes by other means. */
  update?(id: string, value: number): void
  dispose?(): void
}
/** What a library tells the frame as it loads (`__w.guiHandler`), to make the windows of nodes, and to say what they are. */
export interface GuiHandlerLike {
  window(node: AudioNode, host: GuiHostLike): Promise<GuiWindowLike | undefined>
  info(node: AudioNode): [string, string][] | undefined
}

/** One node output to look at, by the node's key. */
export interface ScopeRequest {
  key: string
  output: number
  /** Left and right apart too, for the stereometer. */
  stereo?: boolean
  /** Its loudness too. */
  loudness?: boolean
}

export type RecordAction = 'start' | 'drain' | 'stop'

/** What the frame heard since the last call: blocks of 2048 frames, left and right alternate. */
export interface RecordReply {
  rate: number
  chunks: Float32Array[]
  /** The context was left by a new run, or closed: nothing more will come. */
  ended: boolean
  /** Why it did not start. */
  error?: string
}

/** Where a stepped render is after an advance. */
export interface OfflineAdvanced {
  seconds: number
  done: boolean
}

/** How a render goes (`offline`), said by the frame as it happens, with no request. */
export interface OfflineEvent {
  event: 'offline'
  /** `refused`: nothing was rendered, or it could not end, and `reasons` say why. */
  phase: 'rendering' | 'done' | 'refused'
  /** How far the render is, in seconds of the render. */
  seconds: number
  /** Where the takes that were asked for end, in seconds, when there are any. */
  end?: number
  reasons?: string[]
}

/** A take of a recorder of the code, finished: the page saves it. The frame sends it as it comes, with no request. */
export interface TakeEvent {
  event: 'take'
  /** The key of the recorder's node. */
  key: string
  name: string
  rate: number
  firstFrame: number
  frames: number
  /** Left and right alternate. Moved, not copied. */
  blocks: Float32Array[]
}

export type Request =
  | {
      type: 'run'
      code: string
      files: Record<string, string>
      libraryTweaks: boolean
      /** Audio stays suspended and nothing is sent out. */
      warmup: boolean
      /** The libraries that the code imports, with what they need. */
      libraries?: LibrarySource[]
      /** The source of the worklet that measures loudness. */
      meter: string
      /** The sites of the code that are in an instrument: what they make is a voice. */
      instrumentSites: number[]
      /** The name of the output device of the contexts it makes, `''` for the default. */
      sink: string
      /**
       * The output device of each context, by the order they are made in: a name, or `''` for the
       * default one. A context past the end, or with none, gets `sink`.
       */
      sinks?: string[]
      /**
       * The device of each audio input that the code asks for, by the order of its `getUserMedia` calls:
       * a name, or `''` for the one the browser would give. Calls past the end get the default.
       */
      inputs?: string[]
      /** Nothing is sent to the output, while everything is measured. */
      silent: boolean
      /** Recorders of the code make takes. Default yes. */
      recorders?: boolean
      /** The code is rendered, not played: see `OfflineEvent`. */
      offline?: boolean
      /** How long a render may be, in seconds. Default 600. */
      offlineLimit?: number
      /** The page steps the render with `offlineAdvance`: it does not run by itself. */
      offlineStep?: boolean
      /** The frame takes the output of the render (`record`), without a node in the graph. With `offlineStep`. */
      offlineOutput?: boolean
      /** What is muted and soloed from the start, by node key. */
      mix: Mix
      /** CSS custom properties for the page of the frame, which the panels of a module are drawn with. */
      vars?: Record<string, string>
    }
  | { type: 'report' }
  /**
   * Runs code that the document got at its end while it plays, as a module of its own: `imports`
   * are the names of the first module's top level that it may use, `names` those that it adds.
   */
  | {
      type: 'extend'
      code: string
      imports: string[]
      names: string[]
      libraries?: LibrarySource[]
      instrumentSites: number[]
    }
  /** What is muted and soloed now, by node key. */
  | { type: 'mix'; mix: Mix }
  /** Renders a stepped offline run up to that time. Answers where it is, and whether there is nothing left to wait for. */
  | { type: 'offlineAdvance'; seconds: number }
  /** Lets the recorders of the code make takes, or not. */
  | { type: 'recorders'; on: boolean }
  /** Moves every context to the output device of this name. Answered with why it cannot. */
  /** Moves the context at this place, or all of them when there is none, and the ones made later. */
  | { type: 'sink'; device: string; index?: number }
  /** Records what the first context plays, as PCM for the page: it cannot be given a track out of this frame. */
  | { type: 'record'; action: RecordAction }
  | { type: 'set'; key: string; param: string; value: number }
  /** The GUI of a module is made or ended. Answered with why not, if it could not be made. */
  | { type: 'gui'; key: string; open: boolean; libraries?: LibrarySource[] }
  /** A part of the GUI that is open is shown or hidden. */
  | { type: 'guiPart'; part: string; on: boolean }
  /** What is shown of the parts of a GUI, from now on, for every module. */
  | { type: 'guiView'; view: Record<string, boolean> }
  /** What the module says of itself, as lines of a table. */
  | { type: 'info'; key: string; libraries?: LibrarySource[] }
  | { type: 'state'; key: string }
  /** Answered with why the browser refuses the value, if it does. */
  | { type: 'setProp'; key: string; prop: string; value: Primitive; keep: boolean }
  /** New values for numbers of the code, by id. Answered with the ids read only once. */
  | { type: 'numbers'; values: [id: number, value: number][] }
  /** Another value for a slider variable. */
  | { type: 'variable'; name: string; value: number }
  /** The given scopes are opened, all others are closed. */
  | { type: 'live'; scopes: ScopeRequest[] }
  /**
   * Calls an instrument. In `args`, `"time"` stands for a moment shortly ahead on the
   * clock of the newest context. Answered with the id of its voice if it returns one.
   */
  | {
      type: 'play'
      name: string
      args: (number | 'time' | undefined)[]
      /** An error thrown by this call is not recorded: the code did not make it. */
      silent?: boolean
    }
  /** Starts or stops a clip of the runtime, on its clock's next boundary. */
  | { type: 'clip'; id: number; action: 'start' | 'stop' }
  /** `value` is the tempo, for `tempo`. */
  /** The take of a stream out, as PCM like `record`: it starts, hands over what it heard, stops. */
  | { type: 'streamRecord'; key: string; action: RecordAction }
  /** A take of a recorder of the code: starts one with a name, or ends the ones that are on. Answers why not. */
  | { type: 'recorderTake'; key: string; action: 'start' | 'stop'; name?: string }
  /** Ends the takes of every recorder, and answers when they have been sent. */
  | { type: 'recorderEnd' }
  | { type: 'media'; key: string; name: string; value?: Primitive }
  | { type: 'transport'; id: number; action: 'play' | 'stop' | 'tempo'; value?: number }
  /** Lets go of a voice at the current time. */
  | { type: 'release'; voice: number }
  /** MIDI to a plugin that takes it, by the key of its node. */
  | { type: 'midi'; key: string; bytes: number[] }
  | { type: 'resume' }
  /** Ends the run and forgets it, so that the frame can take another. */
  | { type: 'reset' }

export interface FrameStatus {
  /** Changes when the report would: new nodes, edges or source links. */
  version: number
  contexts: { state: AudioContextState; time: number }[]
  /** The browser lets a context start only from a tap in the sandbox, which shows a button. */
  blocked: boolean
  /** Peak of what reaches each context's destination right now. */
  levels: number[]
  errors: string[]
  /** Requests that the CSP of the frame refused, by what the browser reported. */
  refused: { url: string; directive: string }[]
  /** The GUI of a module that is open, and how big it is. */
  gui?: {
    key: string
    width: number
    height: number
    /** The parts of the GUI that can be shown or hidden, and which are shown. Without them, it is one piece. */
    parts?: GuiPart[]
    /** One of the parts is shown at a time, as radio buttons do; else each is shown or hidden alone. */
    exclusive?: boolean
    /** What is shown of the parts, by id: the same for every module, as the app keeps it. */
    view?: Record<string, boolean>
  }
}

export interface GuiPart {
  id: string
  label: string
  on: boolean
}

export interface FrameState extends FrameStatus {
  report: Report
}

/** A transport of `@wada-wada/transport`, as it is now. */
export interface TransportLive {
  /** The n-th that the code made. */
  id: number
  playing: boolean
  /** A start that is waited for is on its way. */
  starting: boolean
  bpm: number
  signature: [number, number]
  /** From 1, as `positionAt` has them. */
  bar: number
  beatInBar: number
}

/** A clip of `@wada-wada/runtime`, a pattern that can be started and stopped. */
export interface ClipLive {
  id: number
  /** For display: what the code named it, or else its pattern. */
  name: string
  /** The call of the top level that made it, for the sandbox to order clips by. */
  site?: number
  state: 'stopped' | 'queued' | 'playing' | 'stopping'
  /** Where its clock is, in cycles, as it is heard. 0 while the clock does not run. */
  cycle: number
}

/**
 * A note that a clip is about to play, a moment before. The times are on the clock of the
 * system (`performance.timeOrigin + performance.now()`, in ms), not the audio clock, so
 * the app can use them without knowing the context.
 */
export interface ClipNote {
  /** `ClipLive.id`. */
  clip: number
  note: number
  at: number
  /** How long it lasts, in ms. */
  length: number
  /** The `@instrument` that it plays, by name, if it is one. */
  instrument?: string
}

/**
 * A MIDI message that a plugin sent, a moment before it is heard. The time is on the clock of the system, as for
 * `ClipNote`.
 */
export interface MidiMessage {
  /** The key of the node of the plugin. */
  node: string
  at: number
  bytes: number[]
}

export interface FrameLive extends FrameStatus {
  clips: ClipLive[]
  transports: TransportLive[]
  /** The notes made by clips since the last call. */
  notes: ClipNote[]
  /** What plugins sent as MIDI since the last call. */
  midi: MidiMessage[]
  /** What each tagged `console.info` said last, by id. */
  says: Record<string, string>
  nodes: Record<string, NodeLive>
  /** By `<key>|<output>`. */
  scopes: Record<string, ScopeData>
}
