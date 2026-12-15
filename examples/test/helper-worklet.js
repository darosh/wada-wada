// A helper called twice by a timer, a constant used in two places, and a worklet in a second
// file that edits must leave alone.
const ctx = new AudioContext()
await ctx.audioWorklet.addModule('noise-processor.js')

const MASTER_LEVEL = 0.6

const master = ctx.createGain()
master.gain.setValueAtTime(MASTER_LEVEL, 0)
master.gain.linearRampToValueAtTime(MASTER_LEVEL * 0.9, 1000)
master.connect(ctx.destination)

const driveGain = ctx.createGain()
driveGain.connect(master)

const noise = new AudioWorkletNode(ctx, 'noise')
const noiseFilter = ctx.createBiquadFilter()
noise.connect(noiseFilter)

// a gain that falls, made for each layer of each hit
function createEnvelope(time, length, level) {
  const env = ctx.createGain()
  env.gain.setValueAtTime(level, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + length)
  const choke = ctx.createGain()
  choke.gain.setValueAtTime(0, time + length + 0.05)
  env.connect(choke)
  return { env, choke }
}

const params = { drive: 0.25, pitch: 55 }

function hit(time) {
  const sineOsc = ctx.createOscillator()
  sineOsc.frequency.setValueAtTime(params.pitch * 3, time)
  sineOsc.frequency.exponentialRampToValueAtTime(params.pitch, time + 0.1)
  driveGain.gain.setValueAtTime(1 + params.drive * params.drive * 15, time)
  const body = createEnvelope(time, 0.35, 1)
  sineOsc.connect(body.env)
  body.choke.connect(driveGain)
  const click = createEnvelope(time, 0.02, 0.5)
  noiseFilter.connect(click.env)
  click.choke.connect(master)
  sineOsc.start(time)
  sineOsc.stop(time + 0.4)
}

// two hits a second
let next = ctx.currentTime + 0.1
setInterval(() => {
  while (next < ctx.currentTime + 0.2) {
    hit(next)
    next += 0.5
  }
}, 50)

/// noise-processor.js
class NoiseProcessor extends AudioWorkletProcessor {
  process(_inputs, outputs) {
    for (const channel of outputs[0])
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1
    return true
  }
}
registerProcessor('noise', NoiseProcessor)
