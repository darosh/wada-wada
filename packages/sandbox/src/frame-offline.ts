/* oxlint-disable unicorn/consistent-function-scoping -- these are sent to the iframe as text with `frame`, so their helpers have to stay inside them */
// Offline recording: the timers of a script on the time of a render, and the loop that steps the render. Sent to the iframe as source
// text and called there: they must not use anything declared outside of them (types are fine).

import type { OfflineAdvanced } from './protocol.ts'

export interface VirtualTimers {
  setTimeout(callback: (...args: unknown[]) => unknown, ms?: number, ...args: unknown[]): number
  setInterval(callback: (...args: unknown[]) => unknown, ms?: number, ...args: unknown[]): number
  clear(id: unknown): void
  /** When the earliest is due, in ms; `undefined` with none. */
  next(): number | undefined
  /** Runs everything due at or before `now` ms, in order of due time and then of creation. Returns how many ran. */
  run(now: number): number
  /** The due time of the handler that runs, or the time of the last run: the virtual time in ms. */
  now(): number
  readonly size: number
  /** How many timers that run once are waiting: an interval alone does not keep a render going. */
  readonly once: number
}

export function virtualTimers(): VirtualTimers {
  interface Entry {
    id: number
    due: number
    every: number | undefined
    callback: (...args: unknown[]) => unknown
    args: unknown[]
  }
  const entries = new Map<number, Entry>()
  let counter = 0
  let time = 0
  const add = (
    callback: Entry['callback'],
    ms: number | undefined,
    args: unknown[],
    repeat: boolean,
  ) => {
    const wait = Number.isFinite(ms) && (ms as number) > 0 ? (ms as number) : 0
    const id = ++counter
    entries.set(id, {
      id,
      due: time + wait,
      every: repeat ? Math.max(1, wait) : undefined,
      callback,
      args,
    })
    return id
  }
  const earliest = (limit: number) => {
    let found: Entry | undefined
    for (const entry of entries.values())
      if (
        entry.due <= limit &&
        (!found || entry.due < found.due || (entry.due === found.due && entry.id < found.id))
      )
        found = entry
    return found
  }
  return {
    setTimeout: (callback, ms, ...args) => add(callback, ms, args, false),
    setInterval: (callback, ms, ...args) => add(callback, ms, args, true),
    clear: (id) => void entries.delete(id as number),
    next() {
      let low: number | undefined
      for (const { due } of entries.values()) if (low === undefined || due < low) low = due
      return low
    },
    run(now) {
      let ran = 0
      for (let entry = earliest(now); entry; entry = earliest(now)) {
        time = Math.max(time, entry.due)
        if (entry.every === undefined) entries.delete(entry.id)
        else entry.due += entry.every
        entry.callback(...entry.args)
        ran++
      }
      time = Math.max(time, now)
      return ran
    },
    now: () => time,
    get size() {
      return entries.size
    },
    get once() {
      let n = 0
      for (const { every } of entries.values()) if (every === undefined) n++
      return n
    },
  }
}

/** What the driver of a render needs of the frame. */
export interface OfflineEnv {
  context: OfflineAudioContext
  timers: VirtualTimers
  /** The browser's own `suspend` and `resume` of the context, which the code cannot have changed. */
  suspend(seconds: number): Promise<void>
  resume(): Promise<void>
  /** Waits until the recorders that were made are ready and what they were asked has been sent to their worklets. */
  settle(): Promise<void>
  /** The farthest frame that a take asked for ends on, how many were asked, and their saving. */
  takes(): { end: number; count: number; saved: Promise<unknown>[]; posted: boolean }
  /** Told that a stop has been seen, to clear what `takes` says was posted. */
  seen(): void
  /** Frames of the render at which it is not run any more. */
  limit: number
  /** The run it belongs to is over: the loop stops. */
  alive(): boolean
  report(progress: { seconds: number; end?: number }): void
}

/**
 * Steps a render: stops at 0 (where what was asked before the render is delivered), at the next due timer, one quantum after a stop
 * where a take was asked for (where that is delivered), and at the end of the takes. Resolves with how it ended.
 */
export async function offlineDriver(env: OfflineEnv): Promise<'done' | 'limit' | 'empty' | 'gone'> {
  const QUANTUM = 128
  const { context, timers } = env
  const rate = context.sampleRate
  const at = (ms: number) => Math.ceil(((ms / 1000) * rate) / QUANTUM) * QUANTUM
  await env.settle()
  if (!env.takes().count && !timers.size) return 'empty'
  let frame = 0
  const first = env.suspend(0)
  void context.startRendering().catch(() => {})
  await first
  let reported = 0
  for (;;) {
    if (!env.alive()) return 'gone'
    timers.run((frame / rate) * 1000)
    await env.settle()
    const { end, count, posted } = env.takes()
    env.seen()
    if (count && frame >= end && !timers.once && !posted) break
    let next = posted ? frame + QUANTUM : Infinity
    const due = timers.next()
    if (!posted) {
      if (due !== undefined) next = Math.min(next, at(due))
      if (count && end > frame) next = Math.min(next, end)
      // nothing is due: the end of what was asked, or on
      if (next === Infinity) next = end > frame ? end : frame + at(1000)
    }
    next = Math.max(next, frame + QUANTUM)
    next = Math.ceil(next / QUANTUM) * QUANTUM
    if (next >= env.limit) return count ? 'limit' : 'empty'
    const reached = env.suspend(next / rate)
    void env.resume()
    await reached
    frame = next
    const now = Date.now()
    if (now - reported > 100) {
      reported = now
      env.report({ seconds: frame / rate, end: end ? end / rate : undefined })
    }
  }
  await Promise.all(env.takes().saved)
  return 'done'
}

/**
 * A render that the page steps: `start` stops it at 0, `advance(seconds)` renders up to that time (stopping at the timers that are
 * due, and one quantum after a take was asked for, as `offlineDriver` does) and answers where it is, which is at or one quantum
 * after the request. The end of it is the page's.
 */
export function offlineStepper(env: OfflineEnv) {
  const QUANTUM = 128
  const { context, timers } = env
  const rate = context.sampleRate
  const at = (ms: number) => Math.ceil(((ms / 1000) * rate) / QUANTUM) * QUANTUM
  let frame = 0
  let posted = false
  const look = async () => {
    timers.run((frame / rate) * 1000)
    await env.settle()
    posted = env.takes().posted
    env.seen()
  }
  return {
    async start() {
      await env.settle()
      const first = env.suspend(0)
      void context.startRendering().catch(() => {})
      await first
      frame = 0
      await look()
    },
    async advance(seconds: number): Promise<OfflineAdvanced> {
      const target = Math.ceil((seconds * rate) / QUANTUM) * QUANTUM
      while ((frame < target || posted) && env.alive()) {
        const due = timers.next()
        let next = posted ? frame + QUANTUM : target
        if (!posted && due !== undefined) next = Math.min(next, at(due))
        next = Math.max(next, frame + QUANTUM)
        if (next >= env.limit) return { seconds: frame / rate, done: true }
        const reached = env.suspend(next / rate)
        void env.resume()
        await reached
        frame = next
        await look()
      }
      const { end, count } = env.takes()
      return { seconds: frame / rate, done: (!count || frame >= end) && !timers.once && !posted }
    },
  }
}
