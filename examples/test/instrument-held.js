// A held instrument for tests: two strings of a key ring until the voice is released.
const ctx = new AudioContext()

const bus = new GainNode(ctx, { gain: 0.4 })
bus.connect(ctx.destination)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity
 * @returns {{ release(time: number): void }}
 */
const _playKey = (time, frequency, velocity = 0.7) => {
  const string1 = new OscillatorNode(ctx, { frequency, type: 'triangle' })
  const string2 = new OscillatorNode(ctx, { frequency, detune: 4, type: 'triangle' })
  const env = new GainNode(ctx, { gain: 0 })
  env.gain.setValueAtTime(velocity * 0.3, time)
  env.gain.setTargetAtTime(velocity * 0.1, time, 0.05)
  string1.connect(env)
  string2.connect(env)
  env.connect(bus)
  string1.start(time)
  string2.start(time)
  return {
    release(when) {
      const end = Math.max(when, time)
      env.gain.cancelAndHoldAtTime(end)
      env.gain.setTargetAtTime(0, end, 0.03)
      string1.stop(end + 0.3)
      string2.stop(end + 0.3)
    },
  }
}
