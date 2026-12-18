// What a mini-notation string means, according to undertone: the oracle of every round trip.
import { Fraction, mini } from '@liminal-hq/undertone'

export interface Onset {
  /** In cycles. */
  at: number
  len: number
  word: string
}

/** The events that start in `cycles` cycles, sorted by time and word. Throws on a bad pattern. */
export function expandMini(source: string, cycles: number): Onset[] {
  const pattern = mini(source, (word: string) => word)
  const haps = pattern.query({ begin: new Fraction(0), end: new Fraction(cycles) })
  return haps
    .filter((h) => h.whole && h.part.begin.eq(h.whole.begin))
    .map((h) => ({
      at: h.whole!.begin.toNumber(),
      len: h.whole!.end.sub(h.whole!.begin).toNumber(),
      word: h.value as string,
    }))
    .toSorted((a, b) => a.at - b.at || a.word.localeCompare(b.word))
}

/** Onsets as comparable text, with times rounded to 1/10000 of a cycle. */
export const signature = (onsets: Onset[]) =>
  onsets.map((o) => `${o.at.toFixed(4)}:${o.len.toFixed(4)}:${o.word}`).join(' ')
