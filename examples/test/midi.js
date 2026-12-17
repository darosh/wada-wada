// Based on piano tone in "Bach: Sinfonia No. 1" from Web Audio Studio: https://app.webaudio.studio/

// Instrument played from the UI.

const ctx = new AudioContext()

const bus = new GainNode(ctx, { gain: 0.5 })
bus.connect(ctx.destination)

// The tone of a piano string: a strong fundamental and quieter overtones
const pianoTone = new PeriodicWave(ctx, {
  imag: [0, 1, 0.5, 0.3, 0.2, 0.12, 0.08, 0.05],
})

/**
 * A key, struck at `time`. It rings until the voice it returns is released,
 * and the damper then stops the strings. A sequencer that knows the length of
 * a note calls `release(time + length)` itself, so there is no duration here.
 *
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz  (a keyboard gives MIDI, the runtime converts)
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playPiano = (time, frequency, velocity = 0.7) => {
  // The two strings are tuned a hair apart: their slow beating is what
  // makes a piano sound alive rather than electronic
  const string1 = new OscillatorNode(ctx, { frequency, periodicWave: pianoTone })
  const string2 = new OscillatorNode(ctx, { frequency, detune: 3, periodicWave: pianoTone })
  const tone = new BiquadFilterNode(ctx)
  const env = new GainNode(ctx, { gain: 0 })

  // Struck: loud at once, a quick drop, then a long soft ring. High
  // strings ring shorter than low ones
  const ring = 1.5 * Math.sqrt(262 / frequency)
  env.gain.setValueAtTime(0.2 * velocity, time)
  env.gain.setTargetAtTime(0.08 * velocity, time, 0.04)
  env.gain.setTargetAtTime(0, time + 0.1, ring)

  // Brightest at the strike, darker as it rings
  tone.frequency.setValueAtTime(frequency * 8, time)
  tone.frequency.setTargetAtTime(frequency * 3, time, 0.1)

  string1.connect(tone)
  string2.connect(tone)
  tone.connect(env).connect(bus)
  string1.start(time)
  string2.start(time)

  return {
    release(when) {
      // The key is let go: the damper stops the strings
      const end = Math.max(when, time)
      env.gain.cancelAndHoldAtTime(end)
      env.gain.setTargetAtTime(0, end, 0.05)
      string1.stop(end + 0.3)
      string2.stop(end + 0.3)
    },
  }
}

/* @wada
{
  "version": 2,
  "keyboards": {
    "keys": {"instruments":["keyboard:echo","monitor:monitor2"]},
    "echo": {"instruments":["playPiano"]}
  },
  "cells": {
    "destination": [0,0],
    "bus": [-1,0],
    "playPiano/env": [-2,0],
    "playPiano/tone": [-3,0],
    "playPiano/string1": [-4,0],
    "playPiano/string2": [-3,-1],
    "instrument:playPiano": [0,-1],
    "keyboard:keys": [-2,-1],
    "midi:midi": [0,-2],
    "midiout:out": [1,-1],
    "monitor:monitor": [1,-2],
    "monitor:monitor2": [-1,-2]
  },
  "midi": {
    "midi": {"instruments":["keyboard:echo","midiout:out","monitor:monitor"],"device":"IAC Driver Bus 1"}
  },
  "midiOut": {
    "out": {"device":"IAC Driver Bus 2"}
  },
  "monitors": {
    "monitor": {},
    "monitor2": {}
  }
}
*/
