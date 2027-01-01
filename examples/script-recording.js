/*
  Recording from the code: a kick and a snare, four bars, saved to files
  `recorder` takes what a node plays. Every take is a file of its own (FLAC in the app, WAV in a
  page of its own), takes can overlap, and each starts and ends on an exact frame.
  The recorders are nodes: click one to start a take, and again to end it and save it.
  Run > Offline recording renders this script without waiting for its 8 seconds, and without sound.
*/
import { Clock, play, recorder } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'

const ctx = new AudioContext()
const clock = new Clock(ctx, { cps: 0.5 }) // a cycle is two seconds

const kickBus = new GainNode(ctx)
const snareBus = new GainNode(ctx)
const mix = new GainNode(ctx)
kickBus.connect(mix)
snareBus.connect(mix)
mix.connect(ctx.destination)

const noise = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate })
const samples = noise.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

const kick = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 150 })
  const env = new GainNode(ctx, { gain: 0.9 })
  osc.frequency.setValueAtTime(150, time)
  osc.frequency.exponentialRampToValueAtTime(45, time + 0.12)
  env.gain.setValueAtTime(0.9, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.4)
  osc.connect(env).connect(kickBus)
  osc.start(time)
  osc.stop(time + 0.4)
}

const snare = (time) => {
  const source = new AudioBufferSourceNode(ctx, { buffer: noise })
  const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1800, Q: 0.7 })
  const env = new GainNode(ctx, { gain: 0.5 })
  env.gain.setValueAtTime(0.5, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.18)
  source.connect(filter).connect(env).connect(snareBus)
  source.start(time)
  source.stop(time + 0.18)
}

play(`[ k ~ ~ ~ k ~ ~ ~, ~ ~ s ~ ~ ~ s ~ ]`, { k: kick, s: snare }, { clock })

// The recorders: one for the mix, one for the kick alone. Each can have any number of takes.
const full = recorder(ctx, mix)
const stem = recorder(ctx, kickBus)

// Four cycles of the mix, and the kick of the same cycles as a stem. They begin on the cycle where
// the clip began (the kick of the first one is in), and end after four, in frames and not in timers.
// A take is not awaited at the top level: the run would wait for the 8 seconds
full.record('kick-snare', { clock, cycles: 4 })
stem.record('kick-only', { clock, cycles: 4 })

// The same by time: the clock began a moment before, so the start is not on a cycle (the kick of
// the first one is lost) and the length is a guess at what the cycles last
// const at = ctx.currentTime + 0.2
// full.record('kick-snare', { at, seconds: 8 })
// stem.record('kick-only', { at, seconds: 8 })

// With a fade in and out (seconds, default 0), for takes that start or end in the middle of a sound
// full.record('kick-snare', { clock, cycles: 4, fadeIn: 0.005, fadeOut: 0.02 })
// stem.record('kick-only', { clock, cycles: 4, fadeIn: 0.005, fadeOut: 0.02 })
