// Tone.js objects as instruments, played by two patterns on one clock, for tests.
import { Clock, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
// not an ES module: it has no exports, and sets the global `Tone`
import 'https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js'

// Tone makes its own context unless it is given one, and a time of ours is one of that context
const ctx = new AudioContext()
Tone.setContext(ctx)
const clock = new Clock(ctx, { cps: 0.5 })

const synth = new Tone.Synth({
  envelope: { attack: 0.02, decay: 0.2, sustain: 0.2, release: 0.5 },
}).toDestination()

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity
 * @returns {{ release(time: number): void }}
 */
const playSynth = (time, frequency, velocity = 1) => {
  synth.triggerAttack(frequency, time, velocity)
  return { release: (when) => synth.triggerRelease(when) }
}

// an oscillator that always runs, with an envelope on its way to the output
const envelope = new Tone.AmplitudeEnvelope({ attack: 0.01, release: 0.3 }).toDestination()
new Tone.Oscillator(220, 'sine').connect(envelope).start()

/**
 * @instrument
 * @param {number} time  @time
 * @returns {{ release(time: number): void }}
 */
const playGate = (time) => {
  envelope.triggerAttack(time)
  return { release: (when) => envelope.triggerRelease(when) }
}

play('c4 e4 g4 e4', playSynth, { clock, name: 'melody' })
play('x ~ x ~', { x: playGate }, { clock, name: 'gate', autostart: false })
