// The recording that the user makes: armed, on, saved. What `capture.ts` does is the take itself.
import {
  NothingPlays,
  SHAPES,
  startTake,
  type CaptureSource,
  type FrameRate,
  type Mode,
  type Shape,
  type Take,
} from './capture.ts'
import type { Primitive } from '@wada-wada/graph'
import type { Session } from './session.svelte.ts'
import { RecorderSign } from './recorder-sign.svelte.ts'
import { RecorderTakes } from './recorder-takes.ts'
import { StreamTakes } from './stream-takes.svelte.ts'

export interface RecordingHost {
  source: CaptureSource
  /** The code plays now. */
  playing: () => boolean
  shape: () => Shape
  fps: () => FrameRate
  /** The 3D view takes the shape and the rate of the picture, or none lets it go. */
  setShape: (shape: { width: number; height: number; fps: number } | undefined) => void
}

/** How often an armed take looks whether the code plays, in ms. */
const WATCH = 200
/** How long what was said of a take stays, in ms. */
const SAID = 4000
/** Two frames: the view has its new size when they are drawn. */
const frames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  )

export class Recording {
  /** Nothing, a take that waits for the code to play, one that is on, one that is being saved. */
  phase = $state<'idle' | 'armed' | 'on' | 'saving'>('idle')
  mode = $state<Mode>('audio')
  /** What was last said of a take, for a moment: why it did not start, what was saved. */
  note = $state('')
  /** Seconds that the take is on. */
  seconds = $state(0)
  /** The takes of stream outs, which the sign says beside this one. */
  readonly streams: StreamTakes
  /** The takes of recorders of the code that end are saved here, and the sign says the ones that are on. */
  readonly recorders: RecorderTakes
  readonly sign = new RecorderSign()
  #host: RecordingHost
  #take: Take | undefined
  #starting = false
  #watch: ReturnType<typeof setInterval> | undefined
  #clock: ReturnType<typeof setInterval> | undefined
  #said: ReturnType<typeof setTimeout> | undefined

  constructor(host: RecordingHost) {
    this.#host = host
    this.streams = new StreamTakes(host.source, (text) => this.#say(text))
    this.recorders = new RecorderTakes(host.source.name, (text) => this.#say(text))
  }

  /** The picture of the view has a shape: it is armed or on for a video. */
  get framed() {
    return this.mode === 'video' && (this.phase === 'armed' || this.phase === 'on')
  }

  /** The key of a mode: arms it, ends the one that is on, or takes back the one that is armed. */
  toggle(mode: Mode): string | undefined {
    if (this.phase === 'saving') return undefined
    if (this.phase === 'on') {
      void this.end()
      return undefined
    }
    if (this.phase === 'armed') {
      if (this.mode === mode) this.#release()
      else {
        this.#release()
        this.#arm(mode)
      }
      return undefined
    }
    this.#arm(mode)
    return undefined
  }

  /** From a scenario: starts one, or ends the one that is on. Returns why it could not. */
  async command(what: Mode | 'stop'): Promise<string | undefined> {
    if (what === 'stop') {
      if (this.phase === 'on') await this.end()
      else if (this.phase === 'armed') this.#release()
      return undefined
    }
    if (this.phase !== 'idle') return 'a recording is on already'
    this.#arm(what)
    return undefined
  }

  /** Ends the one that is on and saves it. */
  async end() {
    const take = this.#take
    if (this.phase !== 'on' || !take) return
    this.phase = 'saving'
    this.#take = undefined
    clearInterval(this.#clock)
    this.#finish(await take.stop())
  }

  /** Says something of a take, for a moment. */
  say(text: string) {
    this.#say(text)
  }

  #arm(mode: Mode) {
    this.mode = mode
    this.phase = 'armed'
    this.#say('')
    if (mode === 'video')
      this.#host.setShape({ ...SHAPES[this.#host.shape()], fps: this.#host.fps() })
    this.#watch = setInterval(() => void this.#try(), WATCH)
    void this.#try()
  }

  /** The shape or the rate was changed: an armed take has the new one. One that is on keeps its own, the file is of it. */
  refit() {
    if (this.phase === 'armed' && this.mode === 'video')
      this.#host.setShape({ ...SHAPES[this.#host.shape()], fps: this.#host.fps() })
  }

  /** Takes back an armed take, with nothing saved. */
  #release() {
    clearInterval(this.#watch)
    this.#host.setShape(undefined)
    this.phase = 'idle'
  }

  async #try() {
    if (this.phase !== 'armed' || this.#starting || !this.#host.playing()) return
    this.#starting = true
    try {
      // the picture has its size before the stream is taken of it
      if (this.mode === 'video') await frames()
      const take = await startTake(this.#host.source, this.mode, (name) => this.#ended(name))
      if (this.phase !== 'armed') {
        await take.stop()
        return
      }
      clearInterval(this.#watch)
      this.#take = take
      this.phase = 'on'
      this.seconds = 0
      const since = performance.now()
      this.#clock = setInterval(
        () => (this.seconds = Math.floor((performance.now() - since) / 1000)),
        250,
      )
    } catch (error) {
      // nothing plays yet: it stays armed
      if (error instanceof NothingPlays) return
      this.#release()
      this.#say(error instanceof Error ? error.message : String(error))
    } finally {
      this.#starting = false
    }
  }

  /** The take ended by itself, as the code ran again. */
  #ended(name: string | undefined) {
    this.#take = undefined
    clearInterval(this.#clock)
    this.#finish(name, '')
  }

  #finish(name: string | undefined, why = '') {
    this.#host.setShape(undefined)
    this.phase = 'idle'
    this.#say(name ? `${why}saved ${name}` : `${why}nothing was recorded`)
  }

  /** Says something for a moment, as the sign does of what was saved. */
  tell(text: string) {
    this.#say(text)
  }

  #say(text: string) {
    clearTimeout(this.#said)
    this.note = text
    if (text) this.#said = setTimeout(() => (this.note = ''), SAID)
  }

  destroy() {
    clearInterval(this.#watch)
    clearInterval(this.#clock)
    clearTimeout(this.#said)
    this.streams.destroy()
    this.sign.destroy()
  }
}

/**
 * A value of what runs, set while the code stays: of a media element, or the take of a stream out.
 * Whether it was one.
 */
export function liveProp(
  session: Session,
  recording: Recording,
  node: string,
  prop: string,
  value: Primitive,
) {
  const live = session.live[node]
  if (live?.media) session.media(node, prop, value)
  else if (live?.streamOut && prop === 'recording') void recording.streams.set(node, value === true)
  else if (live?.recorder && prop === 'recording')
    void session
      .recorderTake(node, value === true ? 'start' : 'stop')
      .then((why) => why && recording.say(why))
  else return false
  return true
}
