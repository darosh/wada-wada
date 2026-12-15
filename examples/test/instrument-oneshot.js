// A one-shot instrument for tests: each hit makes an envelope and its choke, always the same two nodes.
const ctx = new AudioContext()

const bus = new GainNode(ctx, { gain: 0.5 })
bus.connect(ctx.destination)

function createEnvelope(time, length) {
  const env = new GainNode(ctx, { gain: 0 })
  env.gain.setValueAtTime(1, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + length)
  const choke = new GainNode(ctx)
  choke.gain.setValueAtTime(0, time + length + 0.05)
  env.connect(choke).connect(bus)
  return env
}

/**
 * @instrument
 * @param {number} time  @time
 */
const _playHit = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 80 })
  osc.connect(createEnvelope(time, 0.2))
  osc.start(time)
  osc.stop(time + 0.3)
}
