/*
  Galactic3: a big, dark stereo reverb with a vibrato predelay, as an AudioWorklet.

  JavaScript port of Galactic3 by airwindows (Chris Johnson),
  https://github.com/airwindows/airwindows, plugins/LinuxVST/src/Galactic3.

  MIT License. Copyright (c) 2018 Chris Johnson.
  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions: The above copyright
  notice and this permission notice shall be included in all copies or
  substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
  WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. See the airwindows LICENSE.

  Changes from the original:
    - The VST shell (AudioEffectX, programs, chunks, display strings) is an
      AudioWorkletProcessor. The DSP follows processDoubleReplacing(), so the
      float dither of processReplacing() is left out.
    - Parameters A..F are k-rate AudioParams, 0..1, named replace, brightness,
      detune, derez, bigness and drywet. Defaults are the original's.
    - The 12 delay lines of each channel are held in arrays (three stages of
      four lines, left and right side by side) instead of 24 named members;
      the Householder-style mixing (x[i] - sum of the others) is shared by one
      function. The order of operations, the feedback crossing between the
      channels and the buffer sizes are the original's.
    - Buffers are Float64Array, as the original's doubles. Delay lengths still
      scale with "bigness" only, not with the sample rate; derez and the
      lowpass are scaled by sampleRate / 44100, as in the original.
    - The xorshift noise (fpdL, fpdR) that drives the vibrato drift is seeded
      from Math.random() as the original does from rand().
    - Reads outside the 0-1 parameter range are not clamped (the host does it).
*/

/// index.js

const ctx = new AudioContext()
await ctx.audioWorklet.addModule('galactic3-processor.js')

const verb = new AudioWorkletNode(ctx, 'galactic3-processor', {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [2],
})

const p = verb.parameters
p.get('replace').value = 0.5     // 0..1, lower regenerates longer
p.get('brightness').value = 0.5  // 0..1, lowpass in and out of the tank
p.get('detune').value = 0.5      // 0..1, speed of the predelay vibrato
p.get('derez').value = 1         // 0..1, 1 is full rate, lower is lo-fi and darker
p.get('bigness').value = 1     // 0..1, size of the delay lines
p.get('drywet').value = 0.6      // 0..1

const bus = new GainNode(ctx, { gain: 1 })
bus.connect(verb)
verb.connect(ctx.destination)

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
  // The tone of a piano string: a strong fundamental and quieter overtones
  // Based on piano tone in "Bach: Sinfonia No. 1" from Web Audio Studio: https://app.webaudio.studio/
  const pianoTone = new PeriodicWave(ctx, {
    imag: [0, 1, 0.5, 0.3, 0.2, 0.12, 0.08, 0.05],
  })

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

/// galactic3-processor.js

/* global sampleRate */

// per stage: buffer sizes and base delay lengths of the four lines
// (stage 0 = I J K L, stage 1 = A B C D, stage 2 = E F G H)
const SIZES = [
  [6480, 3660, 1720, 680],
  [9700, 6000, 2320, 940],
  [15220, 8460, 4540, 3200],
]
const BASES = [
  [3407, 1823, 859, 331],
  [4801, 2909, 1153, 461],
  [7607, 4217, 2269, 1597],
]
const PREDELAY_SIZE = 3111
const PREDELAY = 256 // delayM
const TAU = Math.PI * 2

// bez[] slots, the undersampling with bezier reconstruction
const A = 0, B = 2, C = 4, IN = 6, UNIN = 8, SAMP = 10, CYCLE = 12 // + 0 for L, + 1 for R

// x[i] - (sum of the others), in place on a copy
const mix = (o) => {
  const s = o[0] + o[1] + o[2] + o[3]
  return [o[0] - (s - o[0]), o[1] - (s - o[1]), o[2] - (s - o[2]), o[3] - (s - o[3])]
}

const xorshift = (v) => {
  v = (v ^ (v << 13)) >>> 0
  v = (v ^ (v >>> 17)) >>> 0
  return (v ^ (v << 5)) >>> 0
}
const seed = () => {
  let v = 1
  while (v < 16386) v = (Math.random() * 0xffffffff) >>> 0
  return v
}

class Galactic3Processor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const k = 'k-rate'
    return [
      { name: 'replace', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: k },
      { name: 'brightness', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: k },
      { name: 'detune', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: k },
      { name: 'derez', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: k },
      { name: 'bigness', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: k },
      { name: 'drywet', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: k },
    ]
  }

  constructor() {
    super()
    // buf[stage][channel][line]
    this.buf = SIZES.map((sizes) => [0, 1].map(() => sizes.map((n) => new Float64Array(n))))
    this.count = SIZES.map(() => [1, 1, 1, 1])
    this.delay = SIZES.map((sizes) => sizes.slice())
    this.fb = [[0, 0, 0, 0], [0, 0, 0, 0]] // feedback per channel
    this.aM = [new Float64Array(PREDELAY_SIZE), new Float64Array(PREDELAY_SIZE)]
    this.countM = 1
    this.vibM = 3.0
    this.oldfpd = 429496.7295
    this.bez = new Float64Array(14)
    this.bez[CYCLE] = 1.0
    this.iirA = [0, 0]
    this.iirB = [0, 0]
    this.fpd = [seed(), seed()]
  }

  process(inputs, outputs, parameters) {
    const out = outputs[0]
    if (out.length === 0) return true
    const outL = out[0]
    const outR = out[1] || out[0]
    const inL = inputs[0] && inputs[0][0]
    const inR = (inputs[0] && inputs[0][1]) || inL

    const pa = parameters.replace[0]
    const pb = parameters.brightness[0]
    const pc = parameters.detune[0]
    const pd = parameters.derez[0]
    const pe = parameters.bigness[0]
    const pf = parameters.drywet[0]

    const overallscale = sampleRate / 44100
    const regen = 0.0625 + (1 - pa) * 0.0625
    const attenuate = (1 - regen / 0.125) * 1.333
    const lowpass = Math.pow(1.00001 - (1 - pb), 2) / Math.sqrt(overallscale)
    const drift = Math.pow(pc, 3) * 0.001
    let derez = pd / overallscale
    if (derez < 0.0005) derez = 0.0005
    if (derez > 1) derez = 1
    derez = 1 / Math.trunc(1 / derez) // hard-locks derez to exact subdivisions of 1
    const size = pe * 1.77 + 0.1
    const wet = 1 - Math.pow(1 - pf, 3)

    const { buf, count, delay, fb, aM, bez, iirA, iirB, fpd } = this
    for (let s = 0; s < 3; s++) for (let k = 0; k < 4; k++) delay[s][k] = Math.trunc(BASES[s][k] * size)

    // buffer index with the original's wrap of out-of-range counts
    const at = (c, d) => c - (c > d ? d + 1 : 0)

    for (let n = 0; n < outL.length; n++) {
      const dry = [inL ? inL[n] : 0, inR ? inR[n] : 0]
      const x = [dry[0], dry[1]]
      for (let ch = 0; ch < 2; ch++) {
        if (Math.abs(x[ch]) < 1.18e-23) x[ch] = fpd[ch] * 1.18e-17
        dry[ch] = x[ch]
      }

      this.vibM += this.oldfpd * drift
      if (this.vibM > TAU) {
        this.vibM = 0
        this.oldfpd = 0.4294967295 + fpd[0] * 0.0000000000618
      }

      // predelay that applies vibrato
      aM[0][this.countM] = x[0] * attenuate
      aM[1][this.countM] = x[1] * attenuate
      this.countM++
      if (this.countM < 0 || this.countM > PREDELAY) this.countM = 0
      const offsets = [(Math.sin(this.vibM) + 1) * 127, (Math.sin(this.vibM + Math.PI / 2) + 1) * 127]
      for (let ch = 0; ch < 2; ch++) {
        const off = offsets[ch]
        const working = Math.trunc(this.countM + off)
        const frac = off - Math.floor(off)
        x[ch] =
          aM[ch][at(working, PREDELAY)] * (1 - frac) +
          aM[ch][at(working + 1, PREDELAY)] * frac
        // initial filter
        iirA[ch] = iirA[ch] * (1 - lowpass) + x[ch] * lowpass
        x[ch] = iirA[ch]
      }

      bez[CYCLE] += derez
      bez[SAMP] += (x[0] + bez[IN]) * derez
      bez[SAMP + 1] += (x[1] + bez[IN + 1]) * derez
      bez[IN] = x[0]
      bez[IN + 1] = x[1]
      if (bez[CYCLE] > 1) {
        // hit the end point and we do a reverb sample
        bez[CYCLE] = 0

        // stage 0 takes the input plus the other channel's feedback
        for (let ch = 0; ch < 2; ch++) {
          const input = bez[SAMP + ch] + bez[UNIN + ch]
          for (let k = 0; k < 4; k++) buf[0][ch][k][count[0][k]] = input + fb[1 - ch][k] * regen
          bez[UNIN + ch] = bez[SAMP + ch]
        }

        const outs = [null, null]
        let stageIn = null
        for (let s = 0; s < 3; s++) {
          if (s > 0) {
            for (let ch = 0; ch < 2; ch++) {
              const m = mix(stageIn[ch])
              for (let k = 0; k < 4; k++) buf[s][ch][k][count[s][k]] = m[k]
            }
          }
          for (let k = 0; k < 4; k++) {
            count[s][k]++
            if (count[s][k] < 0 || count[s][k] > delay[s][k]) count[s][k] = 0
          }
          stageIn = [0, 1].map((ch) =>
            [0, 1, 2, 3].map((k) => buf[s][ch][k][at(count[s][k], delay[s][k])]),
          )
        }
        // stageIn is now the third block: final outputs
        for (let ch = 0; ch < 2; ch++) {
          fb[ch] = mix(stageIn[ch]) // fed back into the input again, a bit
          outs[ch] = (stageIn[ch][0] + stageIn[ch][1] + stageIn[ch][2] + stageIn[ch][3]) / 8
        }

        for (let ch = 0; ch < 2; ch++) {
          bez[C + ch] = bez[B + ch]
          bez[B + ch] = bez[A + ch]
          bez[A + ch] = outs[ch]
          bez[SAMP + ch] = 0
        }
      }

      const cyc = bez[CYCLE]
      for (let ch = 0; ch < 2; ch++) {
        const CB = bez[C + ch] * (1 - cyc) + bez[B + ch] * cyc
        const BA = bez[B + ch] * (1 - cyc) + bez[A + ch] * cyc
        let y = (bez[B + ch] + CB * (1 - cyc) + BA * cyc) * 0.125
        // end filter
        iirB[ch] = iirB[ch] * (1 - lowpass) + y * lowpass
        y = iirB[ch]
        if (wet < 1) y = y * wet + dry[ch] * (1 - wet)
        x[ch] = y
      }

      fpd[0] = xorshift(fpd[0])
      fpd[1] = xorshift(fpd[1])
      outL[n] = x[0]
      outR[n] = x[1]
    }
    return true
  }
}

registerProcessor('galactic3-processor', Galactic3Processor)

/* @wada
{
  "keyboards": {
    "keys": {"instruments":["playPiano"]}
  }
}
*/
