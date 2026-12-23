// The response of a filter is worked out, not asked of a `BiquadFilterNode`: a node made on a
// context that never renders is never let go of by the browser (about 37 KB each, and the 3D view
// asks for a few hundred of them a second). The node is the oracle here.
import { expect, test } from 'vite-plus/test'
import {
  frequencyAt,
  RANGE,
  responseAt,
  TYPES,
  type FilterValues,
} from '../../src/nodes/filter-response.ts'

const context = new OfflineAudioContext(1, 1, 48_000)
const xs = Array.from({ length: 41 }, (_, i) => i / 40)

/** What the browser itself answers, in dB and cut off as the view cuts it off. */
function asked(values: FilterValues) {
  const node = new BiquadFilterNode(context, values)
  const frequencies = Float32Array.from(xs, frequencyAt)
  const magnitude = new Float32Array(xs.length)
  node.getFrequencyResponse(frequencies, magnitude, new Float32Array(xs.length))
  return magnitude.map((m) => {
    const db = 20 * Math.log10(m)
    return Number.isNaN(db) ? -RANGE : Math.min(RANGE, Math.max(-RANGE, db))
  })
}

test('the response that is worked out is the one the browser gives', () => {
  const misses: string[] = []
  let cases = 0
  for (const type of TYPES)
    for (const frequency of [0, 10, 100, 440, 1000, 6000, 15_000, 23_999, 24_000])
      for (const Q of [0, 0.0001, 0.3, 0.7071, 1, 5, 30, 200])
        for (const gain of [-30, 0, 12])
          for (const detune of [-1200, 0, 700]) {
            // a gain only counts for these, and a Q for all but the shelves
            if (gain && !['peaking', 'lowshelf', 'highshelf'].includes(type)) continue
            if (Q === 200 && (gain || detune)) continue
            const values: FilterValues = { type, frequency, Q, gain, detune }
            const want = asked(values)
            const got = responseAt(values, xs)
            cases++
            for (const [i, db] of want.entries())
              if (Math.abs(db - got[i]!) > 0.05) {
                misses.push(
                  `${type} f=${frequency} Q=${Q} g=${gain} d=${detune} at ${xs[i]}: ${got[i]} != ${db}`,
                )
                break
              }
          }
  expect(cases).toBeGreaterThan(1000)
  expect(misses.slice(0, 15)).toEqual([])
})

test('asking again and again makes no node', () => {
  const made: string[] = []
  const Native = globalThis.BiquadFilterNode
  globalThis.BiquadFilterNode = new Proxy(Native, {
    construct(target, args, newTarget) {
      made.push('node')
      return Reflect.construct(target, args, newTarget)
    },
  })
  try {
    for (let i = 0; i < 200; i++)
      responseAt({ type: 'lowpass', frequency: 1000 + i, Q: 1, gain: 0, detune: 0 }, xs)
  } finally {
    globalThis.BiquadFilterNode = Native
  }
  expect(made).toHaveLength(0)
})
