/*
  Drum set on 8 channels
  @wada-wada/runtime `Clock` and `play` mini-notation usage example
 */

/*
  Every drum has an output channel of its own, to record each one apart in a DAW. Choose
  an output device with 8 channels or more on the destination node (an interface, or
  a virtual one such as BlackHole 16ch), and the channels reach the DAW as they are:
    1 kick   2 snare   3 hat   4 open hat   5 clap   6 low tom   7 high tom   8 ride
  On a stereo device only channels 1 and 2 are heard, kick and snare.
  The destination is asked for 16 channels, and the drums use the first 8. With exactly 8,
  Chrome on macOS took the output for 7.1 surround, and only 6 of them reached BlackHole 16ch
  in order. From 9 channels on, each channel goes through as it is.
 */

import { Clock, play } from 'https://darosh.github.io/wada-wada/runtime.min.js'

const ctx = new AudioContext()

// The channels of the output: the drums use the first 8, the rest are silent
const CHANNELS = 16

// Each input of the merger is one channel of the output
const merger = new ChannelMergerNode(ctx, { numberOfInputs: CHANNELS })
merger.connect(ctx.destination)

// A device has as many channels as it has: the destination takes as many as it can, and
// each of them as it is, with no mixing. A new device is a new count, and so a new fit
function fit() {
  const { destination } = ctx
  destination.channelCountMode = 'explicit'
  destination.channelInterpretation = 'discrete'
  destination.channelCount = Math.min(CHANNELS, destination.maxChannelCount)
}
fit()
ctx.addEventListener('sinkchange', fit)

// The level of a drum, on its way to its channel
const stem = (channel, gain = 0.8) => {
  const out = new GainNode(ctx, { gain })
  out.connect(merger, 0, channel)
  return out
}
// 4 dB lower than the others: 0.8 × 10^(-4 / 20)
const kickOut = stem(0, 0.5)
const snareOut = stem(1)
const hatOut = stem(2, 0.6)
const openOut = stem(3, 0.6)
const clapOut = stem(4)
const lowTomOut = stem(5)
const highTomOut = stem(6)
const rideOut = stem(7, 0.5)

// One second of white noise for the snare, hats and clap
const noise = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate })
const samples = noise.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

/** A burst of noise through a filter, with a decay, which is most of a drum. */
function burst(time, out, { type, frequency, Q = 0.7, level, decay }) {
  const source = new AudioBufferSourceNode(ctx, { buffer: noise })
  const filter = new BiquadFilterNode(ctx, { type, frequency, Q })
  const env = new GainNode(ctx, { gain: level })
  env.gain.setValueAtTime(level, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + decay)
  source.connect(filter).connect(env).connect(out)
  source.start(time)
  source.stop(time + decay)
}

/** A sine that falls in pitch, with a decay: a kick or a tom. */
function thump(time, out, { from, to, drop, level, decay }) {
  const osc = new OscillatorNode(ctx, { frequency: from })
  const env = new GainNode(ctx, { gain: level })
  osc.frequency.setValueAtTime(from, time)
  osc.frequency.exponentialRampToValueAtTime(to, time + drop)
  env.gain.setValueAtTime(level, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + decay)
  osc.connect(env).connect(out)
  osc.start(time)
  osc.stop(time + decay)
}

/**
 * @instrument
 * @param {number} time  @time
 */
const playKick = (time) =>
  thump(time, kickOut, { from: 150, to: 45, drop: 0.12, level: 0.9, decay: 0.4 })

/**
 * @instrument
 * @param {number} time  @time
 */
const playSnare = (time) => {
  burst(time, snareOut, { type: 'bandpass', frequency: 1800, level: 0.5, decay: 0.18 })
  thump(time, snareOut, { from: 220, to: 150, drop: 0.05, level: 0.3, decay: 0.1 })
}

/**
 * @instrument
 * @param {number} time  @time
 */
const playHat = (time) =>
  burst(time, hatOut, { type: 'highpass', frequency: 7000, level: 0.25, decay: 0.05 })

/**
 * @instrument
 * @param {number} time  @time
 */
const playOpen = (time) =>
  burst(time, openOut, { type: 'highpass', frequency: 6000, level: 0.25, decay: 0.35 })

/**
 * @instrument
 * @param {number} time  @time
 */
const playClap = (time) => {
  // three quick bursts and a tail
  for (const offset of [0, 0.011, 0.022])
    burst(time + offset, clapOut, {
      type: 'bandpass',
      frequency: 1200,
      Q: 1.2,
      level: 0.4,
      decay: 0.02,
    })
  burst(time + 0.033, clapOut, { type: 'bandpass', frequency: 1200, Q: 1.2, level: 0.35, decay: 0.2 })
}

/**
 * @instrument
 * @param {number} time  @time
 */
const playLowTom = (time) =>
  thump(time, lowTomOut, { from: 140, to: 80, drop: 0.2, level: 0.7, decay: 0.45 })

/**
 * @instrument
 * @param {number} time  @time
 */
const playHighTom = (time) =>
  thump(time, highTomOut, { from: 220, to: 130, drop: 0.2, level: 0.7, decay: 0.35 })

/**
 * @instrument
 * @param {number} time  @time
 */
const playRide = (time) => {
  // metal: noise high up, and a ring of square waves at unrelated pitches
  burst(time, rideOut, { type: 'highpass', frequency: 9000, level: 0.12, decay: 0.8 })
  for (const frequency of [3270, 4410, 5530]) {
    const osc = new OscillatorNode(ctx, { type: 'square', frequency })
    const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 8000, Q: 0.5 })
    const env = new GainNode(ctx, { gain: 0.05 })
    env.gain.setValueAtTime(0.05, time)
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.6)
    osc.connect(band).connect(env).connect(rideOut)
    osc.start(time)
    osc.stop(time + 0.6)
  }
}

// A bar of 16 steps is a cycle, at 100 beats a minute. The eight rows play together
const clock = new Clock(ctx, { cps: 100 / 60 / 4 })

play(
  `[
    kick ~ ~ ~ ~ ~ kick ~ ~ ~ kick ~ ~ kick ~ ~,
    ~ ~ ~ ~ snare ~ ~ ~ ~ ~ ~ ~ snare ~ ~ ~,
    hat ~ hat hat hat ~ hat ~ hat ~ hat ~ hat ~ hat hat,
    ~ ~ ~ ~ ~ ~ ~ open ~ ~ ~ ~ ~ ~ ~ ~,
    ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ clap ~ ~ ~,
    ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ lowtom lowtom,
    ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ hightom hightom ~ ~,
    ride ~ ~ ~ ride ~ ~ ~ ride ~ ~ ~ ride ~ ~ ~
  ]`,
  {
    kick: playKick,
    snare: playSnare,
    hat: playHat,
    open: playOpen,
    clap: playClap,
    lowtom: playLowTom,
    hightom: playHighTom,
    ride: playRide,
  },
  { clock },
)
