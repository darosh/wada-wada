// Snippets
// Small reusable sound blocks, each one a function (so a group) with a tip above it.
// Every function stands on its own: copy one and connect its `input` node to your source and its `output` node onward.
// The last line of each function is a stand-in connection to the destination, so it is in the graph.
//
// Ported from the prebuilt composites of the visualwebaudio project (MIT, Milton Läufer).

const ctx = new AudioContext()

// oscillator bank: three detuned saws
function oscillatorBank() {
  const osc1 = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 220, detune: 0 })
  const osc2 = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 220, detune: 7 })
  const osc3 = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 220, detune: -7 })
  const gain1 = new GainNode(ctx, { gain: 0.1 })
  const gain2 = new GainNode(ctx, { gain: 0.1 })
  const gain3 = new GainNode(ctx, { gain: 0.1 })
  const output = new GainNode(ctx, { gain: 1 })
  osc1.connect(gain1).connect(output)
  osc2.connect(gain2).connect(output)
  osc3.connect(gain3).connect(output)
  osc1.start()
  osc2.start()
  osc3.start()
  output.connect(ctx.destination)
}

// lfo: slow oscillator for modulating params
function lfo() {
  const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 1 })
  const output = new GainNode(ctx, { gain: 1 })
  osc.connect(output)
  osc.start()
  output.connect(ctx.destination)
}

// delay: feedback echo, wet/dry
function delayEffect() {
  const input = new GainNode(ctx)
  const line = new DelayNode(ctx, { delayTime: 0.3, maxDelayTime: 5 })
  const feedback = new GainNode(ctx, { gain: 0.4 })
  const wet = new GainNode(ctx, { gain: 0.5 })
  const dry = new GainNode(ctx, { gain: 0.5 })
  const output = new GainNode(ctx)
  input.connect(dry).connect(output)
  input.connect(line)
  line.connect(feedback).connect(line)
  line.connect(wet).connect(output)
  output.connect(ctx.destination)
}

// reverb: convolver on a generated noise tail, wet/dry
function reverb() {
  const seconds = 2.5
  const length = Math.floor(ctx.sampleRate * seconds)
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c)
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3)
    }
  }
  const input = new GainNode(ctx)
  const convolver = new ConvolverNode(ctx, { buffer: impulse })
  const wet = new GainNode(ctx, { gain: 0.4 })
  const dry = new GainNode(ctx, { gain: 0.6 })
  const output = new GainNode(ctx)
  input.connect(dry).connect(output)
  input.connect(convolver).connect(wet).connect(output)
  output.connect(ctx.destination)
}

// chorus: two delay lines swung by an lfo
function chorus() {
  const input = new GainNode(ctx)
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 1.5 })
  const depth = new GainNode(ctx, { gain: 0.002 })
  const delay1 = new DelayNode(ctx, { delayTime: 0.025 })
  const delay2 = new DelayNode(ctx, { delayTime: 0.03 })
  const wet = new GainNode(ctx, { gain: 0.5 })
  const dry = new GainNode(ctx, { gain: 0.5 })
  const output = new GainNode(ctx)
  lfo.connect(depth)
  depth.connect(delay1.delayTime)
  depth.connect(delay2.delayTime)
  input.connect(delay1).connect(wet)
  input.connect(delay2).connect(wet)
  input.connect(dry).connect(output)
  wet.connect(output)
  lfo.start()
  output.connect(ctx.destination)
}

// phaser: three allpass filters swept by an lfo
function phaser() {
  const input = new GainNode(ctx)
  const filter1 = new BiquadFilterNode(ctx, { type: 'allpass', frequency: 1000, Q: 1 })
  const filter2 = new BiquadFilterNode(ctx, { type: 'allpass', frequency: 1000, Q: 1 })
  const filter3 = new BiquadFilterNode(ctx, { type: 'allpass', frequency: 1000, Q: 1 })
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.5 })
  const depth = new GainNode(ctx, { gain: 500 })
  const wet = new GainNode(ctx, { gain: 0.5 })
  const dry = new GainNode(ctx, { gain: 0.5 })
  const output = new GainNode(ctx)
  input.connect(filter1).connect(filter2).connect(filter3).connect(wet)
  input.connect(dry)
  wet.connect(output)
  dry.connect(output)
  lfo.connect(depth)
  depth.connect(filter1.frequency)
  depth.connect(filter2.frequency)
  depth.connect(filter3.frequency)
  lfo.start()
  output.connect(ctx.destination)
}

// filter sweep: resonant lowpass with an lfo on the cutoff
function filterSweep() {
  const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1000, Q: 10 })
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.5 })
  const depth = new GainNode(ctx, { gain: 500 })
  lfo.connect(depth)
  depth.connect(filter.frequency)
  lfo.start()
  filter.connect(ctx.destination)
}

// tremolo: amplitude wobble
function tremolo() {
  const amp = new GainNode(ctx, { gain: 0.75 })
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 5 })
  const depth = new GainNode(ctx, { gain: 0.25 })
  lfo.connect(depth)
  depth.connect(amp.gain)
  lfo.start()
  amp.connect(ctx.destination)
}

// auto panner: moves the sound left and right
function autoPanner() {
  const panner = new StereoPannerNode(ctx, { pan: 0 })
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.2 })
  const depth = new GainNode(ctx, { gain: 1 })
  lfo.connect(depth)
  depth.connect(panner.pan)
  lfo.start()
  panner.connect(ctx.destination)
}

// ring modulator: input times a sine, robotic and metallic
function ringModulator() {
  const gain = new GainNode(ctx, { gain: 0 })
  const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 200 })
  osc.connect(gain.gain)
  osc.start()
  gain.connect(ctx.destination)
}

// compressor: with makeup gain
function compressor() {
  const comp = new DynamicsCompressorNode(ctx, {
    threshold: -24,
    knee: 30,
    ratio: 12,
    attack: 0.003,
    release: 0.25,
  })
  const makeup = new GainNode(ctx, { gain: 1.5 })
  comp.connect(makeup)
  makeup.connect(ctx.destination)
}

// envelope: attack, decay, sustain and release on a gain
function envelope() {
  const osc = new OscillatorNode(ctx, { type: 'triangle', frequency: 220 })
  const gain = new GainNode(ctx, { gain: 0 })
  const level = new GainNode(ctx, { gain: 0.2 })
  osc.connect(gain).connect(level)
  osc.start()
  // a note every 2 seconds: attack 0.05, decay 0.3 to sustain 0.6, release 0.5 after 1 second
  for (let t = 0; t < 32; t += 2) {
    gain.gain.setTargetAtTime(1, t, 0.05 / 3)
    gain.gain.setTargetAtTime(0.6, t + 0.05, 0.3 / 3)
    gain.gain.setTargetAtTime(0, t + 1, 0.5 / 3)
  }
  level.connect(ctx.destination)
}

oscillatorBank()
lfo()
delayEffect()
reverb()
chorus()
phaser()
filterSweep()
tremolo()
autoPanner()
ringModulator()
compressor()
envelope()

/* @wada
{
  "version": 2,
  "tips": {
    "bank": { "text": "Oscillator bank" },
    "lfo": { "text": "LFO" },
    "delay": { "text": "Delay" },
    "reverb": { "text": "Reverb" },
    "chorus": { "text": "Chorus" },
    "phaser": { "text": "Phaser" },
    "sweep": { "text": "Filter sweep" },
    "tremolo": { "text": "Tremolo" },
    "panner": { "text": "Auto panner" },
    "ring": { "text": "Ring modulator" },
    "compressor": { "text": "Compressor" },
    "envelope": { "text": "Envelope" }
  }
}
*/
