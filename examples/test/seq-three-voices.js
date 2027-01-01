// One pattern, three voices, for tests: a bar is 2.5 s, with 4 kicks, 2 snares and 9 hats in it.
import { Clock, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'

const ctx = new AudioContext()
const clock = new Clock(ctx, { cps: 0.4 })
const bus = new GainNode(ctx, { gain: 0.5 })
bus.connect(ctx.destination)

const noise = new AudioBuffer({ length: ctx.sampleRate / 4, sampleRate: ctx.sampleRate })
const samples = noise.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

/** @instrument */
const playKick = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 60 })
  const env = new GainNode(ctx)
  env.gain.setValueAtTime(1, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.2)
  osc.connect(env).connect(bus)
  osc.start(time)
  osc.stop(time + 0.25)
}

/** @instrument */
const playSnare = (time) => {
  const source = new AudioBufferSourceNode(ctx, { buffer: noise })
  const env = new GainNode(ctx)
  env.gain.setValueAtTime(0.6, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.15)
  source.connect(env).connect(bus)
  source.start(time)
}

/** @instrument */
const playHat = (time) => {
  const source = new AudioBufferSourceNode(ctx, { buffer: noise })
  const env = new GainNode(ctx)
  env.gain.setValueAtTime(0.3, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.04)
  source.connect(env).connect(bus)
  source.start(time)
}

play(
  '[kick*4, ~ snare ~ snare, hat*8 hat]',
  { kick: playKick, snare: playSnare, hat: playHat },
  { clock },
)
