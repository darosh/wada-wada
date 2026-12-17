// The notes that were played lately on each node of the graph, for the MIDI scope.

/** A note, when it started and when it ended, in seconds of the clock. Not ended: `null`. */
export type Played = readonly [note: number, from: number, to: number | null]

/** How many seconds are kept, and shown. */
export const KEEP = 6

export function createNoteLog(now: () => number = () => performance.now() / 1000) {
  const logs = new Map<string, Played[]>()
  const fresh = (log: Played[]) => log.filter(([, , to]) => to === null || now() - to <= KEEP)
  return {
    now,
    on(node: string, note: number) {
      logs.set(node, [...fresh(logs.get(node) ?? []), [note, now(), null]])
    },
    off(node: string, note: number) {
      const log = logs.get(node)
      const open = log?.findLastIndex(([n, , to]) => n === note && to === null) ?? -1
      if (log && open >= 0) log[open] = [note, log[open]![1], now()]
    },
    /** What was played lately. */
    of(node: string): readonly Played[] {
      const log = fresh(logs.get(node) ?? [])
      logs.set(node, log)
      return log
    },
  }
}
