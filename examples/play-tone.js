// Sequencing Tone.js instrument

// Two Tone.js objects as instruments played from the UI. Tone's own way is
// triggerAttack and triggerRelease for a live key, and triggerAttackRelease for
// a note of known length. We wrap only the first: the voice we return has a
// `release`, so a sequencer that knows the length calls it at time + length,
// which is what triggerAttackRelease does.

// not an ES module: it has no exports, and sets the global `Tone`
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

/* @wada
{
  "version": 2,
  "keyboards": {
    "keys": {"instruments":["playSynth"]}
  },
  "pads": {
    "gate": {"pitch":60,"instruments":["playGate"]}
  },
  "cells": {
    "destination": [0,0],
    "synth#3": [-1,0],
    "synth#2": [-2,0],
    "synth/output/output": [-3,0],
    "env/output": [-2,-1],
    "synth/envelope/output": [-4,0],
    "env/sig/constantSource/output": [-3,-1],
    "osc/output/output": [-2,-2],
    "synth/envelope/sig/constantSource/output": [-5,0],
    "synth/oscillator/output/output": [-4,-1],
    "env/sig/constantSource/source": [-3,-2],
    "osc/Gain": [-2,-3],
    "synth/envelope/sig/constantSource/source": [-6,0],
    "synth/oscillator/oscillator/output/output": [-5,-1],
    "osc/Oscillator": [-2,-4],
    "synth/oscillator/oscillator/modulationNode": [-6,-1],
    "osc/frequency/constantSource/output": [-2,-5],
    "osc/detune/constantSource/output": [-3,-4],
    "synth/oscillator/oscillator/modulationScale/norm/shaper": [-7,-1],
    "synth/oscillator/oscillator/carrier/output/output": [-6,-2],
    "osc/frequency/constantSource/source": [-3,-5],
    "osc/detune/constantSource/source": [-4,-4],
    "synth/oscillator/oscillator/modulator/output/output": [-8,-1],
    "synth/Gain#2": [-7,-2],
    "synth/Gain": [-9,-1],
    "synth/Oscillator#2": [-8,-2],
    "synth/Oscillator": [-10,-1],
    "synth/oscillator/oscillator/frequency/constantSource/output": [-9,-2],
    "synth/oscillator/oscillator/detune/constantSource/output": [-8,-3],
    "synth/oscillator/oscillator/modulator/frequency/constantSource/output": [-11,-1],
    "synth/oscillator/oscillator/modulator/detune/constantSource/output": [-10,-2],
    "synth/oscillator/oscillator/frequency/constantSource/source": [-9,-3],
    "synth/oscillator/oscillator/harmonicity/output": [-8,-4],
    "synth/oscillator/oscillator/detune/constantSource/source": [-7,-4],
    "synth/oscillator/oscillator/modulator/frequency/constantSource/source": [-12,-1],
    "synth/oscillator/oscillator/modulator/detune/constantSource/source": [-11,-2],
    "synth/frequency/constantSource/output": [-10,-3],
    "synth/detune/constantSource/output": [-7,-5],
    "synth/frequency/constantSource/source": [-11,-3],
    "synth/detune/constantSource/source": [-8,-5],
    "instrument:playSynth": [-11,1],
    "instrument:playGate": [-8,1],
    "keyboard:keys": [-13,1],
    "synth": [0,-2],
    "synth#4": [1,-2],
    "synth/oscillator/oscillator/harmonicity/constantSource/source": [0,-4],
    "synth/oscillator/oscillator/harmonicity/constantSource/output": [1,-4],
    "keyboard:keys2": [-10,1],
    "pad:gate": [-9,1]
  }
}
*/
