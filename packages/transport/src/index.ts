// A transport: what a song is in time. A tempo, a time signature, a loop, a playing flag and a position in beats, tied to the time of an
// audio context. There can be as many as are wanted, each for what follows it (a plugin, a pattern, another transport), and none is
// the one: nothing here looks one up. What follows a transport is told its state (`subscribe`), which is all that it needs, and the
// `Transport` below is all that a runtime of plugins has to know of it, so it is made as an interface, not a class that must be the
// same copy on both sides.
//
// A beat is a quarter note, as in the transport of the Jig spec (`beat`, `beatsPerFrame`). A bar is `beatsPerBar` beats of
// `beatUnit`, which is that many quarters times 4 / beatUnit.

/** The time of the context is all that a transport asks of it. */
export interface TransportContext {
  readonly currentTime: number
}

export interface TransportSignature {
  beatsPerBar: number
  beatUnit: number
}

export interface TransportLoop {
  /** In beats. */
  from: number
  to: number
}

/** What follows a transport is told this, at once when it subscribes and at each change. `beat` is the position at `time`. */
export interface TransportState {
  playing: boolean
  bpm: number
  signature: TransportSignature
  loop: TransportLoop | null
  /** The time of the context that `beat` is at: in the future for a start that is waited for. */
  time: number
  beat: number
}

export interface TransportPosition {
  beat: number
  /** From 1. */
  bar: number
  /** From 1. */
  beatInBar: number
  /** Of {@link TICKS} to a beat, from 0. */
  tick: number
}

export const TICKS = 960

/** How long a start or a stop of another transport is waited for: at a beat, at a bar, or at a number of beats. */
export type TransportQuantize = 'none' | 'beat' | 'bar' | number

export type TransportEventType = 'play' | 'stop' | 'seek' | 'tempo' | 'beat' | 'bar' | 'tick'
export interface TransportEvent {
  type: TransportEventType
  /** In the time of the context: at which it is, or will be, for a `beat` or a `bar` that is told ahead. */
  time: number
  beat: number
  /** From 1, of the bar that the beat is in. */
  bar: number
  /** A `seek` that is the end of a loop: the position is its start, as the loop says. Not one that was asked for. */
  lap?: boolean
}

export interface Transport {
  readonly context: TransportContext
  /** Quarter notes a minute. A change goes on from where the beat is: it does not jump. */
  bpm: number
  signature: TransportSignature
  /** In beats, or `null` for none. */
  loop: TransportLoop | null
  readonly playing: boolean
  /** The length of a bar, in beats. */
  readonly barBeats: number
  /** A start that is waited for (`play` at a time to come, `startWith`) is on its way: it is not playing yet. */
  readonly starting: boolean
  state(): TransportState
  /** The position, at a time of the context: when it is stopped it is where it stopped. */
  beatAt(time: number): number
  /** The time of the context that a beat is at, or `undefined` when it is not rolling. */
  timeAt(beat: number): number | undefined
  positionAt(time: number): TransportPosition
  /** From where it is, or from `from` (in beats); at `at`, a time of the context, when it is given. */
  play(options?: { from?: number; at?: number }): void
  /** It stays where it is, or goes to the start (that of the loop, or 0) with `rewind`. */
  stop(options?: { rewind?: boolean }): void
  seek(beat: number): void
  /**
   * Starts when the other one reaches its next beat, bar or number of beats, or at once if it is not rolling: the two are on one
   * clock, so they do not drift. `from` is where this one starts, as `play` has it.
   */
  startWith(other: Transport, options?: { quantize?: TransportQuantize; from?: number }): void
  /** Calls at once with the state, and at each change. Gives back what ends it. */
  subscribe(listener: (state: TransportState) => void): () => void
  on(type: TransportEventType, listener: (event: TransportEvent) => void): () => void
  /** Stops it, and what it keeps. */
  dispose(): void
}

export interface TransportOptions {
  bpm?: number
  signature?: TransportSignature | [number, number]
  loop?: TransportLoop | null
  /** Starts rolling at once. Default `false`. */
  playing?: boolean
  /** How far ahead a `beat` or a `bar` is told, and a start that is waited for is made, in seconds. Default 0.1. */
  lookahead?: number
  /** How often it looks, in ms. Default 25. */
  interval?: number
  /** For a test: how it is called again and again. */
  timer?: (tick: () => void, interval: number) => () => void
}

const everyInterval = (tick: () => void, interval: number) => {
  const id = setInterval(tick, interval)
  return () => clearInterval(id)
}

const signatureOf = (value: TransportSignature | [number, number]): TransportSignature => {
  const [beatsPerBar, beatUnit] = Array.isArray(value) ? value : [value.beatsPerBar, value.beatUnit]
  if (!Number.isInteger(beatsPerBar) || beatsPerBar < 1)
    throw new RangeError('the beats of a bar must be a whole number above 0')
  if (![1, 2, 4, 8, 16, 32].includes(beatUnit))
    throw new RangeError('the beat unit must be 1, 2, 4, 8, 16 or 32')
  return { beatsPerBar, beatUnit }
}

const checkBpm = (bpm: number) => {
  if (!(bpm > 0) || !Number.isFinite(bpm)) throw new RangeError('the tempo must be above 0')
  return bpm
}

const checkLoop = (loop: TransportLoop | null | undefined) => {
  if (!loop) return null
  if (!(loop.to > loop.from) || loop.from < 0)
    throw new RangeError('a loop ends after it starts, and not before 0')
  return { from: loop.from, to: loop.to }
}

/** Makes a transport on a context. It is stopped at beat 0, at 120 BPM in 4/4, unless the options say otherwise. */
export function createTransport(
  context: TransportContext,
  options: TransportOptions = {},
): Transport {
  const lookahead = options.lookahead ?? 0.1
  const interval = options.interval ?? 25
  const timer = options.timer ?? everyInterval
  let bpm = checkBpm(options.bpm ?? 120)
  let signature = signatureOf(options.signature ?? [4, 4])
  let loop = checkLoop(options.loop)
  let playing = false
  // `beat` is at `time`: from there it goes on at the tempo while it is playing, and it is held while it is not
  let anchor = { time: context.currentTime, beat: 0 }
  /** A start that waits for its time. */
  let pending: { at: number; from: number } | undefined
  /** The next beat to tell of. */
  let nextBeat = 0
  let stopTimer: (() => void) | undefined
  const listeners = new Set<(state: TransportState) => void>()
  const handlers = new Map<TransportEventType, Set<(event: TransportEvent) => void>>()

  const barBeats = () => (signature.beatsPerBar * 4) / signature.beatUnit
  const beatAt = (time: number) =>
    playing ? anchor.beat + ((time - anchor.time) * bpm) / 60 : anchor.beat
  const timeAt = (beat: number) =>
    playing ? anchor.time + ((beat - anchor.beat) * 60) / bpm : undefined
  const barOf = (beat: number) => Math.floor(beat / barBeats()) + 1
  const state = (): TransportState => ({
    playing,
    bpm,
    signature: { ...signature },
    loop: loop && { ...loop },
    time: anchor.time,
    beat: anchor.beat,
  })
  const notify = () => {
    const now = state()
    for (const listener of Array.from(listeners)) listener(now)
  }
  const emit = (type: TransportEventType, time: number, beat: number, lap?: boolean) => {
    const set = handlers.get(type)
    if (!set) return
    const event: TransportEvent = { type, time, beat, bar: barOf(beat), ...(lap ? { lap } : {}) }
    for (const handler of Array.from(set)) handler(event)
  }
  /** The position goes on from this time, at the tempo that is about to change. */
  const hold = (time: number) => {
    anchor = { time, beat: beatAt(time) }
  }

  const wanted = () => playing || !!pending
  const run = () => {
    if (stopTimer || !wanted()) return
    stopTimer = timer(tick, interval)
  }
  const idle = () => {
    if (wanted()) return
    stopTimer?.()
    stopTimer = undefined
  }
  const begin = (at: number, from: number) => {
    playing = true
    anchor = { time: at, beat: from }
    pending = undefined
    nextBeat = Math.ceil(from - 1e-9)
    notify()
    emit('play', at, from)
    run()
  }
  const tick = () => {
    const now = context.currentTime
    if (pending && now >= pending.at - lookahead) begin(pending.at, pending.from)
    if (!playing) return idle()
    // what is scheduled by looking at the time (a pattern) looks now
    emit('tick', now, beatAt(now))
    // a loop: when the end is reached the position is the start, and what follows is told it as a jump
    if (loop) {
      const end = timeAt(loop.to)
      if (end !== undefined && now >= end && anchor.beat < loop.to) {
        anchor = { time: end, beat: loop.from }
        nextBeat = Math.ceil(loop.from - 1e-9)
        notify()
        emit('seek', end, loop.from, true)
      }
    }
    // beats and bars, told ahead of the time that they are at
    if (handlers.get('beat')?.size || handlers.get('bar')?.size) {
      const horizon = beatAt(now + lookahead)
      while (nextBeat < horizon) {
        const beat = nextBeat++
        if (beat < anchor.beat - 1e-9) continue
        const time = timeAt(beat)!
        emit('beat', time, beat)
        if (Math.abs(beat / barBeats() - Math.round(beat / barBeats())) < 1e-9)
          emit('bar', time, beat)
      }
    }
  }

  const transport: Transport = {
    context,
    get bpm() {
      return bpm
    },
    set bpm(value) {
      const next = checkBpm(value)
      if (next === bpm) return
      const now = context.currentTime
      if (playing) hold(Math.max(now, anchor.time))
      bpm = next
      nextBeat = Math.ceil(anchor.beat - 1e-9)
      notify()
      emit('tempo', anchor.time, anchor.beat)
    },
    get signature() {
      return { ...signature }
    },
    set signature(value) {
      signature = signatureOf(value)
      notify()
    },
    get loop() {
      return loop && { ...loop }
    },
    set loop(value) {
      loop = checkLoop(value)
      notify()
    },
    get playing() {
      return playing
    },
    get barBeats() {
      return barBeats()
    },
    get starting() {
      return !!pending
    },
    state,
    beatAt,
    timeAt,
    positionAt(time) {
      const beat = beatAt(time)
      const bars = beat / barBeats()
      const unit = 4 / signature.beatUnit
      const inBar = beat - Math.floor(bars) * barBeats()
      const inBeat = inBar / unit
      return {
        beat,
        bar: Math.floor(bars) + 1,
        beatInBar: Math.floor(inBeat) + 1,
        tick: Math.min(TICKS - 1, Math.floor((inBeat - Math.floor(inBeat)) * TICKS)),
      }
    },
    play(opts = {}) {
      const now = context.currentTime
      const at = opts.at !== undefined && opts.at > now ? opts.at : now
      const from = opts.from ?? (playing ? beatAt(now) : anchor.beat)
      if (at > now) {
        pending = { at, from }
        run()
        return
      }
      begin(at, from)
    },
    stop(opts = {}) {
      pending = undefined
      if (!playing) {
        if (opts.rewind) anchor = { time: context.currentTime, beat: loop?.from ?? 0 }
        idle()
        return
      }
      const now = context.currentTime
      // a start that has not come yet is no position to hold
      const held = Math.max(beatAt(now), anchor.beat)
      playing = false
      anchor = { time: now, beat: opts.rewind ? (loop?.from ?? 0) : held }
      notify()
      emit('stop', now, anchor.beat)
      idle()
    },
    seek(beat) {
      const now = context.currentTime
      anchor = { time: now, beat }
      nextBeat = Math.ceil(beat - 1e-9)
      notify()
      emit('seek', now, beat)
    },
    startWith(other, opts = {}) {
      const now = context.currentTime
      const from = opts.from
      const wait = opts.quantize ?? 'bar'
      const step =
        wait === 'none' ? 0 : wait === 'beat' ? 1 : wait === 'bar' ? other.barBeats : wait
      const rolling = other.playing && step > 0
      if (!rolling) return transport.play(from === undefined ? {} : { from })
      const there = other.beatAt(now)
      // the next line, and not this very time: a start at the beat that is passing is a moment too late to be told
      const line = Math.ceil((there + 1e-6) / step) * step
      const at = other.timeAt(line)!
      transport.play({ ...(from === undefined ? {} : { from }), at })
    },
    subscribe(listener) {
      listeners.add(listener)
      listener(state())
      return () => void listeners.delete(listener)
    },
    on(type, handler) {
      const set = handlers.get(type) ?? new Set()
      handlers.set(type, set)
      set.add(handler)
      return () => void set.delete(handler)
    },
    dispose() {
      pending = undefined
      playing = false
      stopTimer?.()
      stopTimer = undefined
      listeners.clear()
      handlers.clear()
    },
  }
  if (options.playing) transport.play()
  // wada-wada shows it, and plays and stops it. Without it, nothing happens.
  ;(globalThis as { __w?: { transport?: (made: Transport) => void } }).__w?.transport?.(transport)
  return transport
}
