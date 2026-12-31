// The takes of recorders of the code that are on, for the sign of a recording: each is counted from when it was first seen on.
import type { NodeLive } from '@wada-wada/graph'

export interface SignTake {
  /** The node and the name: two takes of one name on two recorders are two. */
  key: string
  name: string
  seconds: number
}

export class RecorderSign {
  takes = $state<SignTake[]>([])
  /** When each take was first seen on, in ms. */
  #since = new Map<string, number>()
  #names = new Map<string, string>()
  #timer: ReturnType<typeof setInterval> | undefined

  /** What the run says now: the takes that are on stay, the ones that ended go. */
  update(live: Record<string, Pick<NodeLive, 'recorder'>>) {
    const seen = new Map<string, string>()
    for (const [node, { recorder }] of Object.entries(live))
      for (const name of recorder?.open ?? []) seen.set(`${node}:${name}`, name)
    const now = performance.now()
    for (const key of this.#since.keys()) if (!seen.has(key)) this.#since.delete(key)
    for (const key of seen.keys()) if (!this.#since.has(key)) this.#since.set(key, now)
    this.#names = seen
    this.#tick()
    if (seen.size && !this.#timer) this.#timer = setInterval(() => this.#tick(), 250)
    if (!seen.size && this.#timer) this.destroy()
  }

  #tick() {
    const now = performance.now()
    this.takes = [...this.#names].map(([key, name]) => ({
      key,
      name,
      seconds: Math.floor((now - this.#since.get(key)!) / 1000),
    }))
  }

  destroy() {
    clearInterval(this.#timer)
    this.#timer = undefined
  }
}
