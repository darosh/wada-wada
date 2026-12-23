// What the nodes are doing, in numbers from 0 to 1, for the autopilot to choose from.
import type { NodeLive } from '@wada-wada/graph'
import { level } from './signal.ts'

export interface Activity {
  /** How loud the node is now, with a short tail. */
  peak: number
  /** How much a value moved lately, falling off in about a second. */
  change: number
  /** How near its lowest and highest param is to the lowest and highest it can be. */
  low: number
  high: number
}

/** How long it takes a peak to fall to about a third, and a change, in ms. */
const PEAK_FALL = 600
const CHANGE_FALL = 800
/** A move of this part of a range is a whole change. */
const FULL = 0.05
/** The part of the range, from its end, that counts as being near it. */
const NEAR = 0.15

const clamp = (n: number) => Math.min(1, Math.max(0, n))

const normal = (p: NodeLive['params'][string]) => {
  const { value, min, max } = p
  if (min !== undefined && max !== undefined && Number.isFinite(min + max) && max > min)
    return clamp((value - min) / (max - min))
  return undefined
}

export class ActivityReader {
  readonly #seen = new Map<string, Activity & { values: Map<string, number> }>()

  update(live: Record<string, NodeLive>, ms: number) {
    for (const id of this.#seen.keys()) if (!(id in live)) this.#seen.delete(id)
    for (const [id, node] of Object.entries(live)) {
      const was = this.#seen.get(id)
      const values = new Map<string, number>()
      let moved = 0
      let [low, high] = [0, 0]
      for (const [name, p] of Object.entries(node.params)) {
        const n = normal(p)
        // a param without a range counts by how far it went, as a part of its size
        const v = n ?? p.value / (Math.abs(p.value) + 1)
        values.set(name, v)
        const before = was?.values.get(name)
        if (before !== undefined) moved += Math.abs(v - before)
        if (n !== undefined) {
          low = Math.max(low, clamp(1 - n / NEAR))
          high = Math.max(high, clamp(1 - (1 - n) / NEAR))
        }
      }
      const heard = level(node.signal?.peak ?? 0, 'audio')
      this.#seen.set(id, {
        peak: Math.max(heard, (was?.peak ?? 0) * Math.exp(-ms / PEAK_FALL)),
        change: Math.max(clamp(moved / FULL), (was?.change ?? 0) * Math.exp(-ms / CHANGE_FALL)),
        low,
        high,
        values,
      })
    }
  }

  read(id: string): Activity {
    const { peak, change, low, high } = this.#seen.get(id) ?? {
      peak: 0,
      change: 0,
      low: 0,
      high: 0,
    }
    return { peak, change, low, high }
  }
}
