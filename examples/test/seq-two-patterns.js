// Two hands for tests: the right hand plays by itself, the left is launched into its bar. A cycle is 3.2 s.
import { Clock, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'

const ctx = new AudioContext()
const clock = new Clock(ctx, { cps: 1 / 3.2 })
const bus = new GainNode(ctx, { gain: 0.4 })
bus.connect(ctx.destination)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @returns {{ release(time: number): void }}
 */
const playKey = (time, frequency) => {
  const string1 = new OscillatorNode(ctx, { frequency, type: 'triangle' })
  const env = new GainNode(ctx)
  env.gain.setValueAtTime(0.3, time)
  string1.connect(env).connect(bus)
  string1.start(time)
  return {
    release(when) {
      env.gain.setTargetAtTime(0, when, 0.03)
      string1.stop(when + 0.3)
    },
  }
}

play('c4 e4 g4 e4 c5 g4 e4 c4', playKey, { clock, name: 'right hand' })
play('c2 ~ g2 ~', playKey, { clock, name: 'left hand', autostart: false })
