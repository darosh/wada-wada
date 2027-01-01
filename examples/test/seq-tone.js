// Sequencing Tone.js instrument

/*
  Two Tone.js objects as instruments, played from the UI and from patterns. Tone's own way is
  triggerAttack and triggerRelease for a live key, and triggerAttackRelease for
  a note of known length. We wrap only the first: the voice we return has a
  `release`, so a sequencer that knows the length calls it at time + length,
  which is what triggerAttackRelease does.
*/

// not an ES module: it has no exports, and sets the global `Tone`
import { Clock, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
import 'https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js'

// Tone makes its own context unless it is given one. A `time` of ours is a
// time of that context, so both have to be the same
const ctx = new AudioContext()
Tone.setContext(ctx)

const synth = new Tone.Synth({
  oscillator: {
    type: 'amtriangle',
    harmonicity: 0.5,
    modulationType: 'sine',
  },
  envelope: {
    attackCurve: 'exponential',
    attack: 0.05,
    decay: 0.2,
    sustain: 0.2,
    release: 1.5,
  },
  portamento: 0.05,
}).toDestination()

/**
 * A monophonic synth: a new note while one is held glides to it
 * (portamento), and releasing any of them releases the synth.
 *
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playSynth = (time, frequency, velocity = 1) => {
  synth.triggerAttack(frequency, time, velocity)
  return { release: (when) => synth.triggerRelease(when) }
}

// An oscillator that always runs, and an envelope on its way to the output
const env = new Tone.AmplitudeEnvelope({
  attack: 0.11,
  decay: 0.21,
  sustain: 0.5,
  release: 1.2,
}).toDestination()

// create an oscillator and connect it to the envelope
const osc = new Tone.Oscillator({
  partials: [3, 2, 1],
  type: 'custom',
  frequency: 'C#4',
  volume: -8,
})
  .connect(env)
  .start()

/**
 * A gate: the envelope opens and closes the oscillator, which has a pitch of
 * its own, so there is no note.
 *
 * @instrument
 * @param {number} time  @time
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playGate = (time, velocity = 1) => {
  env.triggerAttack(time, velocity)
  return { release: (when) => env.triggerRelease(when) }
}

// A tempo that both clips share. A cycle is two seconds
const clock = new Clock(ctx, { cps: 0.5 })

// the synth plays notes, `[e4 c4]` is two of them in the time of one
play('c4 e4 g4 [e4 c4]', playSynth, { clock, name: 'synth' })

// The gate has no note: a word of the pattern is the name of the instrument
// and its length is how long the envelope stays open
play('gate@3 ~', { gate: playGate }, { clock, name: 'gate', autostart: false })
