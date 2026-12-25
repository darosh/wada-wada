// Messages between the app and the sandbox iframe, over a MessageChannel.
import type { Mix, NodeLive, Primitive, Report, ScopeData } from '@wada-wada/graph'

/** One node output to look at, by the node's key. */
export interface ScopeRequest {
  key: string
  output: number
  /** Left and right apart too, for the stereometer. */
  stereo?: boolean
  /** Its loudness too. */
  loudness?: boolean
}

export type Request =
  | {
      type: 'run'
      code: string
      files: Record<string, string>
      libraryTweaks: boolean
      /** Audio stays suspended and nothing is sent out. */
      warmup: boolean
      /** The source of `@wada-wada/runtime`, when the code imports it. */
      runtime?: string
      /** The source of the worklet that measures loudness. */
      meter: string
      /** The sites of the code that are in an instrument: what they make is a voice. */
      instrumentSites: number[]
      /** The name of the output device of the contexts it makes, `''` for the default. */
      sink: string
      /** Nothing is sent to the output, while everything is measured. */
      silent: boolean
      /** What is muted and soloed from the start, by node key. */
      mix: Mix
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
      runtime?: string
      instrumentSites: number[]
    }
  /** What is muted and soloed now, by node key. */
  | { type: 'mix'; mix: Mix }
  /** Moves every context to the output device of this name. Answered with why it cannot. */
  | { type: 'sink'; device: string }
  | { type: 'set'; key: string; param: string; value: number }
  /** The GUI of a module is made or ended. Answered with why not, if it could not be made. */
  | { type: 'gui'; key: string; open: boolean }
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
  /** Lets go of a voice at the current time. */
  | { type: 'release'; voice: number }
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
  gui?: { key: string; width: number; height: number }
}

export interface FrameState extends FrameStatus {
  report: Report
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

export interface FrameLive extends FrameStatus {
  clips: ClipLive[]
  /** The notes made by clips since the last call. */
  notes: ClipNote[]
  /** What each tagged `console.info` said last, by id. */
  says: Record<string, string>
  nodes: Record<string, NodeLive>
  /** By `<key>|<output>`. */
  scopes: Record<string, ScopeData>
}
