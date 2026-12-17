// The numbers of the sound, as an agent reads them: collected over a while, then reduced.

/** Edges of the bands of the spectrum, in Hz: each band reaches to the next edge. */
export const BANDS = [0, 100, 200, 400, 800, 1600, 3200, 6400, 24_000]

/** A level under which there is nothing to hear: -80 dBFS. */
export const SILENCE = 1e-4

export interface Tally {
  /** Samples seen, and the largest. */
  n: number
  peak: number
  sum: number
  sumSquares: number
  /** Both channels: the samples seen, and the products of them. */
  pairs: number
  ll: number
  rr: number
  lr: number
  mid: number
  side: number
  /** The spectrum, summed over the pictures seen. */
  bands: number[]
  pictures: number
}

export const tally = (): Tally => ({
  n: 0,
  peak: 0,
  sum: 0,
  sumSquares: 0,
  pairs: 0,
  ll: 0,
  rr: 0,
  lr: 0,
  mid: 0,
  side: 0,
  bands: Array.from({ length: BANDS.length - 1 }, () => 0),
  pictures: 0,
})

/** Takes in samples of one channel, as the destination plays them. */
export function addWave(t: Tally, wave: ArrayLike<number>) {
  for (let i = 0; i < wave.length; i++) {
    const x = wave[i]!
    t.n++
    t.sum += x
    t.sumSquares += x * x
    if (Math.abs(x) > t.peak) t.peak = Math.abs(x)
  }
}

/** Takes in the two channels, to tell how wide the sound is. */
export function addStereo(t: Tally, left: ArrayLike<number>, right: ArrayLike<number>) {
  const n = Math.min(left.length, right.length)
  for (let i = 0; i < n; i++) {
    const l = left[i]!
    const r = right[i]!
    t.pairs++
    t.ll += l * l
    t.rr += r * r
    t.lr += l * r
    t.mid += ((l + r) / 2) ** 2
    t.side += ((l - r) / 2) ** 2
  }
}

/** Takes in a picture of the spectrum: 0 to 255 per frequency bin, evenly up to half the sample rate. */
export function addSpectrum(t: Tally, spectrum: ArrayLike<number>, sampleRate: number) {
  const binHz = sampleRate / 2 / spectrum.length
  const sums = Array.from({ length: t.bands.length }, () => 0)
  const counts = Array.from({ length: t.bands.length }, () => 0)
  for (let i = 0; i < spectrum.length; i++) {
    const hz = (i + 0.5) * binHz
    const band = BANDS.findIndex((edge, b) => hz >= edge && hz < BANDS[b + 1]!)
    if (band < 0) continue
    sums[band] += spectrum[i]! / 255
    counts[band]++
  }
  for (let b = 0; b < sums.length; b++) t.bands[b] += counts[b] ? sums[b] / counts[b] : 0
  t.pictures++
}

export interface Measured {
  peak: number
  /** The level: the root of the mean of the squares. */
  rms: number
  /** The mean of the samples: a sound should sit on zero. */
  dc: number
  /** The peak reaches or passes full scale. */
  clipping: boolean
  silent: boolean
  /** -1 to 1: 1 when both sides are the same, 0 when they are unrelated, -1 when opposite. */
  correlation?: number
  /** 0 to 1: 0 is mono, about 0.7 is two unrelated signals, 1 is opposite. The share of the side in all. */
  width?: number
  /** The mean magnitude of each band of `BANDS`, 0 to 1. */
  bands: number[]
}

const round = (x: number) => Math.round(x * 1e4) / 1e4

export function report(t: Tally): Measured {
  const rms = t.n ? Math.sqrt(t.sumSquares / t.n) : 0
  const both = t.ll > 0 && t.rr > 0
  const sound = t.mid + t.side
  return {
    peak: round(t.peak),
    rms: round(rms),
    dc: round(t.n ? t.sum / t.n : 0),
    clipping: t.peak >= 1,
    silent: t.peak < SILENCE,
    ...(t.pairs && both ? { correlation: round(t.lr / Math.sqrt(t.ll * t.rr)) } : {}),
    ...(t.pairs && sound > 0 ? { width: round(Math.sqrt(t.side / sound)) } : {}),
    bands: t.bands.map((b) => round(t.pictures ? b / t.pictures : 0)),
  }
}
