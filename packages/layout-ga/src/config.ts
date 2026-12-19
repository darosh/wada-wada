// Everything that tunes the search, in one place. A caller can override any of it, by pieces.

/** What a layout costs: lower is better. Each weight is for one thing that is counted. */
export const WEIGHTS = {
  /** A node's distance from the middle of its group, in cells, summed over a group. */
  compact: 8,
  /** A link, for every cell it is long beyond the first. */
  length: 4,
  /** The steepness of the length: above 1, one very long link costs more than two half as long. */
  lengthPower: 1.4,
  /** A side of a cell that a second link, and a third, runs along. */
  overlap: 2,
  /**
   * A straight link that passes through a cell of another node. The app takes it round, so
   * this is a stand-in for the detour; with `detour` above 0 the links go round and it is a
   * count of what the straight lines would have crossed.
   */
  blocked: 1,
  /**
   * Links go round the nodes through empty cells, as the app draws them, and every cell that
   * this adds to a link costs this much. Their length and overlaps are then those of the way
   * round. 0 leaves all that out, and links are straight lines, which is faster.
   */
  detour: 0,
  /** Every cell between a node and its nearest node, past `gapFree` of them. Squared. */
  gap: 3,
  /** Cells of space around a node that cost nothing. */
  gapFree: 2,
  /** The square of the shorter side of the box that holds all of the nodes, in cells. */
  area: 0.5,
  /** How far the box is from the wanted shape, as the square of the log of the ratio, per node. */
  shape: 1,
} as const

export const GA = {
  population: 12,
  /** The most generations that are run. */
  generations: 2400,
  /** Generations without a better layout, after which it is done. */
  stall: 240,
  /** The best that go on unchanged. */
  elite: 3,
  /** How many are drawn for a parent, of which the best is taken. */
  tournament: 3,
  /** The chance that a child has two parents, else it is a mutated copy of one. */
  crossover: 0.7,
  /** The chance of one more swap after each swap that was made. */
  moreSwaps: 0.25,
  /** The chance that a swap puts a node near where it is, else anywhere in the box. */
  nearSwap: 0.6,
  /** How far a near swap reaches, in cells. */
  near: 2,
  /** The part of the first population that is made from nothing, not from the seeds. */
  fresh: 0.25,
  /** After this many generations without a better layout, half of the population is made anew. */
  shake: 60,
  /** Width over height that the box of the nodes aims for. */
  aspect: 16 / 10,
  seed: 1,
} as const

export interface Config {
  weights: { -readonly [K in keyof typeof WEIGHTS]: number }
  ga: { -readonly [K in keyof typeof GA]: number }
}

export type ConfigOverride = { weights?: Partial<Config['weights']>; ga?: Partial<Config['ga']> }

export const resolve = (override: ConfigOverride = {}): Config => ({
  weights: { ...WEIGHTS, ...override.weights },
  ga: { ...GA, ...override.ga },
})
