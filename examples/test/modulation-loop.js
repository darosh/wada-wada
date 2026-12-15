// Modulation and a loop: an LFO moves the cutoff of a filter and the pitch of an oscillator,
// and a delay feeds itself. Numbers to edit: a detune, a Q and gains.
const ctx = new AudioContext()

const osc = ctx.createOscillator()
osc.type = 'sawtooth'
osc.frequency.value = 110
osc.detune.value = 7
// no detune of its own
const subOsc = ctx.createOscillator()
subOsc.frequency.value = 55
const subGain = ctx.createGain()
subGain.gain.value = 0.4

const filter = ctx.createBiquadFilter()
filter.frequency.value = 600
filter.Q.value = 6

const lfo = ctx.createOscillator()
lfo.frequency.value = 0.2
const lfoDepth = ctx.createGain()
lfoDepth.gain.value = 300
const vibratoDepth = ctx.createGain()
vibratoDepth.gain.value = 6

const delay = ctx.createDelay(2)
delay.delayTime.value = 0.45
const feedback = ctx.createGain()
feedback.gain.value = 0.4

const analyser = ctx.createAnalyser()
const master = ctx.createGain()
master.gain.value = 0.5

osc.connect(filter)
subOsc.connect(subGain)
subGain.connect(filter)
lfo.connect(lfoDepth)
lfo.connect(vibratoDepth)
lfoDepth.connect(filter.frequency)
vibratoDepth.connect(osc.detune)
filter.connect(delay)
delay.connect(feedback)
feedback.connect(delay)
filter.connect(master)
delay.connect(master)
master.connect(analyser)
master.connect(ctx.destination)

for (const source of [osc, subOsc, lfo]) source.start()
