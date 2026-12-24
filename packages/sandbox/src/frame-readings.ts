/* oxlint-disable unicorn/consistent-function-scoping -- this is sent to the iframe as text with `frame`, so its helpers have to stay inside it */
// What the frame reads off of nodes to report them: signals, settings, and the pictures of buffers
// and curves. Sent to the iframe as source text and called there: it must not use anything declared
// outside of it (types are fine).

import type { Setting } from '@wada-wada/graph'

export function readings() {
  const samples = (analyser: AnalyserNode) => {
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    return data
  }
  /**
   * The same, into an array kept for each size, for readers that are done with it before the next
   * read. What is handed on needs `samples`.
   */
  const kept = new Map<number, Float32Array<ArrayBuffer>>()
  const glimpse = (analyser: AnalyserNode) => {
    let data = kept.get(analyser.fftSize)
    if (!data) kept.set(analyser.fftSize, (data = new Float32Array(analyser.fftSize)))
    analyser.getFloatTimeDomainData(data)
    return data
  }
  const peakOf = (data: Float32Array) => {
    let peak = 0
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]!))
    return peak
  }

  const settingOf = (name: string, value: unknown): Setting => {
    if (name === 'type' && value === 'custom') return { data: 'PeriodicWave' }
    if (value instanceof AudioBuffer) return { data: `AudioBuffer, ${value.duration.toFixed(2)} s` }
    if (ArrayBuffer.isView(value))
      return { data: `${value.constructor.name}, ${(value as Float32Array).length} points` }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      return { value }
    const empty = { buffer: 'AudioBuffer', curve: 'Float32Array' }[name] ?? 'object'
    return { data: value ? value.constructor.name : `${empty}, not set` }
  }

  /**
   * What an analyser of the code hears, as it is set, thinned to what a picture of it can
   * show. `analyser` is the one beside it.
   */
  const analysisOf = (theirs: AnalyserNode, analyser: AnalyserNode) => {
    analyser.fftSize = theirs.fftSize
    analyser.smoothingTimeConstant = theirs.smoothingTimeConstant
    // the least is below the most at every step, or the browser refuses it
    analyser.minDecibels = -10_000
    analyser.maxDecibels = theirs.maxDecibels
    analyser.minDecibels = theirs.minDecibels
    const data = glimpse(analyser)
    // from where the wave rises through zero, so that a steady tone stands still
    let start = 0
    for (let i = 1; i < data.length / 2; i++)
      if (data[i - 1]! < 0 && data[i]! >= 0) {
        start = i
        break
      }
    const wave = Array.from(
      { length: 128 },
      (_, i) => data[start + Math.floor((i * (data.length - start)) / 128)]!,
    )
    const bins = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(bins)
    const top = analyser.context.sampleRate / 2
    /** The bin at a place of an axis from 20 Hz to the top. */
    const binAt = (x: number) => Math.floor((20 * (top / 20) ** x * bins.length) / top)
    const spectrum = Array.from({ length: 64 }, (_, i) => {
      let most = 0
      const from = Math.min(bins.length - 1, binAt(i / 64))
      for (let bin = from; bin <= Math.max(from, binAt((i + 1) / 64) - 1); bin++)
        most = Math.max(most, bins[bin] ?? 0)
      return most / 255
    })
    return { wave, spectrum }
  }

  /** The peaks of each buffer, found once. */
  const peaksFound = new WeakMap<AudioBuffer, number[]>()
  const PEAKS = 24
  const peaksOf = (buffer: AudioBuffer) => {
    let found = peaksFound.get(buffer)
    if (!found) {
      const data = buffer.getChannelData(0)
      found = Array.from({ length: PEAKS }, (_, i) =>
        peakOf(data.subarray((i * data.length) / PEAKS, ((i + 1) * data.length) / PEAKS)),
      )
      peaksFound.set(buffer, found)
    }
    return found
  }

  /** 64 points of each curve of a wave shaper, found once. */
  const curvesFound = new WeakMap<Float32Array, number[]>()
  const curveOf = (curve: Float32Array) => {
    let found = curvesFound.get(curve)
    if (!found) {
      found = Array.from(
        { length: 64 },
        (_, i) => curve[Math.round((i * (curve.length - 1)) / 63)]!,
      )
      curvesFound.set(curve, found)
    }
    return found
  }

  return { samples, glimpse, peakOf, settingOf, analysisOf, peaksOf, curveOf }
}
