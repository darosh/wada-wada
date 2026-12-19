// A benchmark: adds oscillators until the audio thread cannot keep up, then stops.
//
// Every second it starts PER_STEP more oscillators, each with a gain of its own, all going to
// one bus. The audio clock is read against the wall clock: when the thread falls behind, the
// clock is late, and when it is late by more than LAG_LIMIT twice in a row the benchmark
// stops all and says how many oscillators it had. The destination shows the same in its info.
//
// Run it in wada-wada and outside, to see what the instruments of wada-wada cost: the
// difference in the count is the price of its gates and taps. Closing other tabs and apps
// makes the numbers more steady. Raise PER_STEP to find the limit faster.

const PER_STEP = 10
/** Seconds that the audio clock may be behind its first reading. */
const LAG_LIMIT = 0.1
const STEP_MS = 1000

const ctx = new AudioContext()
const bus = new GainNode(ctx)
bus.connect(ctx.destination)

const oscillators = []
const add = () => {
  const gain = new GainNode(ctx, { gain: 0.0004 })
  const osc = new OscillatorNode(ctx, { frequency: 100 + Math.random() * 900 })
  osc.connect(gain).connect(bus)
  osc.start()
  oscillators.push(osc)
}

let base
let late = 0
let steps = 0
const timer = setInterval(() => {
  if (ctx.state !== 'running') return
  const behind = performance.now() / 1000 - ctx.currentTime
  // the first reading is made with some oscillators, after the context has started
  if (base === undefined) base = behind
  const lag = behind - base
  late = lag > LAG_LIMIT ? late + 1 : 0
  console.log(`${oscillators.length} oscillators, clock ${lag.toFixed(3)} s behind`)
  if (late >= 2) {
    clearInterval(timer)
    const count = oscillators.length
    for (const osc of oscillators) osc.stop()
    console.log(
      `limit: the audio thread fell behind at ${count} oscillators (${count * 2 + 1} nodes), ` +
        `after ${steps} steps`,
    )
    return
  }
  steps++
  for (let i = 0; i < PER_STEP; i++) add()
}, STEP_MS)

ctx.resume()
