// A clock that runs clips: patterns that start and stop on its cycles. See
// doc/concept/patterns.md.
import { Fraction, hasOnset, type Hap, type Pattern } from '@liminal-hq/undertone'
import type { Transport } from '@wada-wada/transport'

/** Windows of a cycle that are looked at, each on its own. Exact, unlike seconds. */
export const GRID = 64

/** What a clock needs of an `AudioContext`. */
export interface TimeSource {
  readonly currentTime: number
}

export interface ClockOptions {
  /** Cycles per second. Default 0.5, a cycle of two seconds. */
  cps?: number
  /** How far ahead of the audio clock events are made, in seconds. Default 0.1. */
  lookahead?: number
  /** How often to look, in ms. Default 25. */
  interval?: number
  /**
   * Calls `tick` every `interval` ms and returns what stops it. Default
   * `setInterval`. Tests drive `tick` themselves.
   */
  timer?: (tick: () => void, interval: number) => () => void
  /**
   * Runs on a transport: its cycles are the bars of the transport (or `cycleBeats` of it), so what plays is where the transport is,
   * at its tempo, and only while it plays. Starting a clip does not start the transport, and `cps` is the transport's tempo.
   */
  transport?: Transport
  /** Beats of the transport in a cycle, when they are not a bar of it. */
  cycleBeats?: number
}

/** One event of a pattern that starts now. Times are in seconds of the audio clock. */
export interface Onset<T> {
  value: T
  time: number
  /** How long the event lasts. */
  length: number
}

export type ClipState = 'stopped' | 'queued' | 'playing' | 'stopping'

export interface ClipOptions<T> {
  /** Called for each event that starts. */
  trigger: (onset: Onset<T>) => void
  /**
   * Whole cycles of the clock that a start or stop waits for, as when launching a
   * clip in a session view. 0 is at once, the default is 1.
   */
  quantize?: number
  /** Starts it right away. Default `true`. */
  autostart?: boolean
  /** For display. */
  name?: string
}

const timeout = (tick: () => void, interval: number) => {
  const id = setInterval(tick, interval)
  return () => clearInterval(id)
}

const whole = (x: number) => Math.abs(x - Math.round(x)) < 1e-9

export class Clock {
  readonly context: TimeSource
  readonly lookahead: number
  readonly interval: number
  #timer: NonNullable<ClockOptions['timer']>
  #stopTimer?: () => void
  #cps: number
  /** Window `anchor` starts at `anchorTime`. */
  #anchor = 0
  #anchorTime = 0
  /** The next window to make events for. */
  #next = 0
  /** The windows of the laps of a loop that are gone: a window and this are the place of it on the line that does not wrap. */
  #lapped = 0
  #clips = new Set<Clip<any>>()
  readonly transport?: Transport
  #cycleBeats?: number
  #unbind: (() => void)[] = []
  /** On a transport: whether it is rolling, which is when the clock is. */
  #bound = false

  constructor(context: TimeSource, options: ClockOptions = {}) {
    this.context = context
    this.#cps = options.cps ?? 0.5
    this.lookahead = options.lookahead ?? 0.1
    this.interval = options.interval ?? 25
    this.#timer = options.timer ?? timeout
    if (options.transport) {
      this.transport = options.transport
      this.#cycleBeats = options.cycleBeats
      this.#bind(options.transport)
    }
  }

  /** The beats of a cycle, on a transport. */
  get cycleBeats() {
    return this.#cycleBeats ?? this.transport?.barBeats ?? 0
  }

  /** The first window that is not before the beat. */
  #windowOf(beat: number) {
    return Math.ceil((beat / this.cycleBeats) * GRID - 1e-9)
  }

  #bind(transport: Transport) {
    // it looks when the transport does: that is when the transport is playing, and the one timer is the transport's
    const go = (beat: number) => {
      this.#next = this.#windowOf(beat)
      this.#bound = true
    }
    const halt = () => {
      this.#bound = false
    }
    if (transport.playing) go(transport.beatAt(this.context.currentTime))
    this.#unbind.push(
      transport.on('play', (e) => go(e.beat)),
      // the lap of a loop is not a jump: what was made for it is there, from the start of the loop
      transport.on('seek', (e) => {
        if (!e.lap) return go(e.beat)
        const before = this.#next
        if (this.#loop()) this.#lap()
        else go(e.beat)
        this.#lapped += before - this.#next
      }),
      transport.on('stop', halt),
      transport.on('tick', () => this.tick()),
    )
  }

  /** Lets go of the transport. */
  dispose() {
    for (const off of this.#unbind.splice(0)) off()
    this.#bound = false
    this.stop()
  }

  get running() {
    return this.transport ? this.#bound : !!this.#stopTimer
  }

  get cps() {
    return this.transport ? this.transport.bpm / 60 / this.cycleBeats : this.#cps
  }

  /**
   * Changes the tempo. What was already made for the next 0.1 s or so stays as it
   * was, and the clock goes on from there. Cycles are not skipped or repeated.
   */
  set cps(value: number) {
    if (!(value > 0)) throw new RangeError('cps must be above 0')
    if (this.transport) {
      this.transport.bpm = value * 60 * this.cycleBeats
      return
    }
    if (this.running) {
      this.#anchorTime = this.#timeOf(this.#next)
      this.#anchor = this.#next
    }
    this.#cps = value
  }

  /** The cycle at the next window to be made, which is what a start waits for. */
  get cycle() {
    return this.#next / GRID
  }

  /**
   * The time of the audio clock at which a cycle begins, as the clock runs now (a change of tempo moves what is later). Infinity on a
   * transport that does not play. Only means something while `running`.
   */
  timeOfCycle(cycle: number) {
    return this.#timeOf(Math.round(cycle * GRID))
  }

  /** Starts counting cycles, from 0 a moment from now. Does nothing when it runs. */
  start() {
    // on a transport it is the transport that starts
    if (this.running || this.transport) return
    this.#anchor = this.#next = 0
    this.#anchorTime = this.context.currentTime + 0.05
    this.#stopTimer = this.#timer(() => this.tick(), this.interval)
  }

  /** Stops the clock and all clips on it. A clip can be started again. */
  stop() {
    this.#stopTimer?.()
    this.#stopTimer = undefined
    for (const clip of this.#clips) clip.reset()
  }

  #timeOf(window: number) {
    if (this.transport) return this.transport.timeAt((window / GRID) * this.cycleBeats) ?? Infinity
    return this.#anchorTime + (window - this.#anchor) / GRID / this.#cps
  }

  /**
   * The loop of the transport in windows, when it is whole windows: those that go on past its end are the start of it again, and are
   * made before the transport is there, so that the first note of a lap is on time. Else nothing: a loop that is not a number of
   * windows is waited for.
   */
  #loop() {
    const loop = this.transport?.loop
    if (!loop) return undefined
    const start = (loop.from / this.cycleBeats) * GRID
    const length = ((loop.to - loop.from) / this.cycleBeats) * GRID
    return whole(start) && whole(length) && length > 0
      ? { start: Math.round(start), length: Math.round(length) }
      : undefined
  }

  /** A window past the end of the loop is the one of the start that it is. */
  #folded(window: number) {
    const loop = this.#loop()
    return loop && window >= loop.start + loop.length
      ? loop.start + ((window - loop.start) % loop.length)
      : window
  }

  /** A window on the line that does not wrap, as it is in the loop. What a clip starts and stops at is on that line. */
  _fold(window: number) {
    const loop = this.#loop()
    const at = window - this.#lapped
    return loop && at >= loop.start ? loop.start + ((at - loop.start) % loop.length) : at
  }

  /** The transport wrapped: the windows that were made past the end are made, and what comes is from the start. */
  #lap() {
    this.#next = this.#folded(this.#next)
  }

  /** Whether a window starts at or after the end of a loop that cannot be made ahead. */
  #pastLoop(window: number) {
    const loop = this.transport?.loop
    return !!loop && !this.#loop() && (window / GRID) * this.cycleBeats >= loop.to - 1e-9
  }

  /** Makes the events that start before now plus the lookahead. */
  tick() {
    if (!this.running) return
    const now = this.context.currentTime
    while (this.#timeOf(this.#next) < now + this.lookahead) {
      // a loop is wrapped by the transport, which tells of it (`seek`) and from where the windows go on: those of beyond its end
      // would be made again, from its start
      if (this.#pastLoop(this.#next)) break
      const window = this.#next++
      // the time is that of the window as it goes on past the end, the window is the one that it is in the loop
      const time = this.#timeOf(window)
      const folded = this.#folded(window)
      const line = window + this.#lapped
      for (const clip of this.#clips) clip.window(line, folded, time, this.cps, now)
    }
  }

  /** @internal */
  _attach(clip: Clip<any>) {
    this.#clips.add(clip)
  }

  /** @internal The first window that a start or stop at this quantization waits for. */
  _boundary(quantize: number) {
    const step = Math.round(quantize * GRID)
    // on a transport that is stopped, from where it stands
    const next =
      (this.transport && !this.running
        ? this.#windowOf(this.transport.beatAt(this.context.currentTime))
        : this.#next) + this.#lapped
    return step > 0 ? Math.ceil(next / step) * step : next
  }

  /** @internal */
  _forget(clip: Clip<any>) {
    this.#clips.delete(clip)
  }
}

/** A pattern on a clock, that can be started and stopped. */
export class Clip<T> {
  readonly clock: Clock
  readonly pattern: Pattern<T>
  readonly name: string
  quantize: number
  #trigger: ClipOptions<T>['trigger']
  #state: ClipState = 'stopped'
  #startWindow = 0
  #stopWindow = Infinity

  constructor(clock: Clock, pattern: Pattern<T>, options: ClipOptions<T>) {
    this.clock = clock
    this.pattern = pattern
    this.name = options.name ?? ''
    this.quantize = options.quantize ?? 1
    this.#trigger = options.trigger
    clock._attach(this)
    if (options.autostart ?? true) this.start()
  }

  get state() {
    return this.#state
  }

  /**
   * Starts from the first cycle of the pattern at the next boundary of the clock.
   * While it plays or is about to, nothing happens, except that a stop is taken back.
   */
  start({ quantize = this.quantize }: { quantize?: number } = {}) {
    if (this.#state === 'playing' || this.#state === 'queued') return
    if (this.#state === 'stopping') {
      this.#stopWindow = Infinity
      this.#state = 'playing'
      return
    }
    this.clock.start()
    this.#startWindow = this.clock._boundary(quantize)
    this.#stopWindow = Infinity
    this.#state = 'queued'
  }

  /** Stops at the next boundary of the clock. Notes already made still sound. */
  stop({ quantize = this.quantize }: { quantize?: number } = {}) {
    if (this.#state === 'queued') return void (this.#state = 'stopped')
    if (this.#state !== 'playing') return
    this.#stopWindow = this.clock._boundary(quantize)
    this.#state = 'stopping'
  }

  /** Takes it off the clock for good. */
  dispose() {
    this.#state = 'stopped'
    this.clock._forget(this)
  }

  /** @internal */
  reset() {
    this.#state = 'stopped'
  }

  /** @internal */
  window(window: number, folded: number, time: number, cps: number, now: number) {
    if (this.#state === 'stopped') return
    if (window >= this.#stopWindow) return void (this.#state = 'stopped')
    if (window < this.#startWindow) return
    if (this.#state === 'queued') this.#state = 'playing'
    // the pattern goes on from the start of the clip, in the loop that it is in: a lap is the start of it again
    const local = folded - this.clock._fold(this.#startWindow)
    const begin = new Fraction(local, GRID)
    const haps: Hap<T>[] = this.pattern.query({ begin, end: new Fraction(local + 1, GRID) })
    for (const hap of haps) {
      if (!hasOnset(hap) || !hap.whole) continue
      const at = time + hap.whole.begin.sub(begin).toNumber() / cps
      // a timer that was late must not make a burst of old notes
      if (at < now - 0.05) continue
      this.#trigger({
        value: hap.value,
        time: at,
        length: hap.whole.end.sub(hap.whole.begin).toNumber() / cps,
      })
    }
  }
}
