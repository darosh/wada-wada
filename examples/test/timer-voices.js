// Voices made by a timer: each hit calls a function that makes its own nodes, so the graph has
// one node for the function and many instances. A hat and a kick: 4 hats and 2 kicks a second.
const ctx = new AudioContext()

const bus = ctx.createGain()
bus.gain.value = 0.7
bus.connect(ctx.destination)

const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
const samples = noise.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

function playHat(time) {
  const source = ctx.createBufferSource()
  source.buffer = noise
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 7000
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.4, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.05)
  source.connect(high).connect(env).connect(bus)
  source.start(time)
  source.stop(time + 0.06)
}

function playKick(time) {
  const osc = ctx.createOscillator()
  osc.frequency.setValueAtTime(150, time)
  osc.frequency.exponentialRampToValueAtTime(45, time + 0.12)
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.9, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.3)
  osc.connect(env).connect(bus)
  osc.start(time)
  osc.stop(time + 0.32)
}

// a step is a quarter of a second: a hat on each, a kick on every second
let step = 0
let next = ctx.currentTime + 0.1
setInterval(() => {
  while (next < ctx.currentTime + 0.2) {
    playHat(next)
    if (step % 2 === 0) playKick(next)
    step++
    next += 0.25
  }
}, 50)
