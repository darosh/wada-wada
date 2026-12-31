// The takes of stream outs of the code: each is the sound that its stream carries, as FLAC, whatever
// else records. The sign of a recording says them beside the global take.
import type { RecordAction, RecordReply } from '@wada-wada/sandbox'
import { fadeBlocks, FADE, save } from './capture.ts'
import { encodeFlac } from './flac.ts'

/** What takes it: the take of a stream out, as PCM. */
interface Source {
  streamRecord(node: string, action: RecordAction): Promise<RecordReply | undefined> | undefined
  /** What the file is called, before its time: the name of the patch. */
  name(): string
}

/** How often a take is asked for what it heard, in ms. */
const POLL = 40

interface Running {
  rate: number
  kept: Float32Array[]
  timer: ReturnType<typeof setInterval>
  since: number
  /** It is being saved. */
  closing?: Promise<void>
}

export class StreamTakes {
  /** Seconds of each take that is on, by node. */
  seconds = $state<Record<string, number>>({})
  #source: Source
  /** Says what was saved, or why a take did not start. */
  #say: (text: string) => void
  #running = new Map<string, Running>()
  #clock: ReturnType<typeof setInterval> | undefined

  constructor(source: Source, say: (text: string) => void) {
    this.#source = source
    this.#say = say
  }

  /** A click on a stream out: it starts a take, or ends it and saves the file. */
  set(node: string, on: boolean) {
    return on ? this.#start(node) : this.#end(node)
  }

  async #start(node: string) {
    if (this.#running.has(node)) return
    const first = await this.#source.streamRecord(node, 'start')
    if (!first || first.error) return this.#say(first?.error ?? 'run the code to record')
    const running: Running = {
      rate: first.rate,
      kept: [],
      since: performance.now(),
      timer: setInterval(() => void this.#drain(node), POLL),
    }
    this.#running.set(node, running)
    this.seconds[node] = 0
    this.#clock ??= setInterval(() => this.#tick(), 250)
  }

  #tick() {
    for (const [node, { since }] of this.#running)
      this.seconds[node] = Math.floor((performance.now() - since) / 1000)
  }

  async #drain(node: string) {
    const running = this.#running.get(node)
    if (!running || running.closing) return
    const heard = await this.#source.streamRecord(node, 'drain')
    if (!heard || running.closing) return
    running.kept.push(...heard.chunks)
    // the code ran again, or stopped: what there is is saved
    if (heard.ended) void this.#end(node)
  }

  #end(node: string) {
    const running = this.#running.get(node)
    if (!running) return
    return (running.closing ??= (async () => {
      clearInterval(running.timer)
      const last = await this.#source.streamRecord(node, 'stop')
      if (last) running.kept.push(...last.chunks)
      this.#running.delete(node)
      delete this.seconds[node]
      if (!this.#running.size) {
        clearInterval(this.#clock)
        this.#clock = undefined
      }
      if (!running.kept.length) return this.#say('nothing was recorded')
      fadeBlocks(running.kept, running.rate, FADE)
      this.#say(
        `saved ${save(encodeFlac(running.kept, running.rate), 'flac', this.#source.name())}`,
      )
    })())
  }

  /** Whether a take is on, for a stream out. */
  has(node: string) {
    return this.#running.has(node)
  }

  destroy() {
    for (const { timer } of this.#running.values()) clearInterval(timer)
    clearInterval(this.#clock)
  }
}
