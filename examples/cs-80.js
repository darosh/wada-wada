/*
  Slow ambient pad progression scheduled with setInterval.
  CompositeSource (pad) and CompositeFX (reverb) usage example
  inline @tip and @info usage example.
  Press C for collapsing the composite nodes.
*/

const ctx = new AudioContext()

/*
  Bi-timbral CS-80 style pad voice.
  Layer I:  three brassy saws -> high-pass -> resonant low-pass swell.
  Layer II: two squares + a triangle an octave down -> softer, darker low-pass.
  `layerMix` crossfades the two layers. Both filters track the pitch.
  @tip annotates every instance of the class
*/
/** @tip Voices */
class Cs80Pad extends ConstantSourceNode {
  #output

  constructor(
    context,
    { frequency = 220, spread = 9, drift = 5, cutoff = 1000, layerMix = 0.5, gain = 0.06 } = {},
  ) {
    super(context)

    // reports the range and default of a param, which stays a real, connectable one
    const range = (param, min, max, value) => {
      for (const [key, v] of Object.entries({ minValue: min, maxValue: max, defaultValue: value }))
        Object.defineProperty(param, key, { value: v, enumerable: true })
      return param
    }

    const pitch = new ConstantSourceNode(context, { offset: frequency })
    const apart = new ConstantSourceNode(context, { offset: spread })
    const wander = new ConstantSourceNode(context, { offset: drift })
    const sweep = new ConstantSourceNode(context, { offset: cutoff })
    const blend = new ConstantSourceNode(context, { offset: layerMix })
    const output = new GainNode(context, { gain })
    pitch.start()
    apart.start()
    wander.start()
    sweep.start()
    blend.start()

    // shared vibrato, in cents
    const vibLfo = new OscillatorNode(context, { frequency: 5.1 })
    const vibrato = new GainNode(context, { gain: 3.5 })
    vibLfo.connect(vibrato)
    vibLfo.start()

    // layer levels: I = 1 - blend, II = blend
    const levelI = new GainNode(context, { gain: 1 })
    const invert = new GainNode(context, { gain: -1 })
    const levelII = new GainNode(context, { gain: 0 })
    blend.connect(invert).connect(levelI.gain)
    blend.connect(levelII.gain)

    // layer I filters
    const high = new BiquadFilterNode(context, { type: 'highpass', frequency: 55, Q: 0.7 })
    const lowI = new BiquadFilterNode(context, { type: 'lowpass', frequency: 0, Q: 5 })
    // layer II filter: darker, less resonant
    const lowII = new BiquadFilterNode(context, { type: 'lowpass', frequency: 0, Q: 1.5 })
    const darker = new GainNode(context, { gain: 0.55 })
    const track = new GainNode(context, { gain: 3 })
    sweep.connect(lowI.frequency)
    sweep.connect(darker).connect(lowII.frequency)
    pitch.connect(track)
    track.connect(lowI.frequency)
    track.connect(lowII.frequency)

    high.connect(lowI).connect(levelI).connect(output)
    lowII.connect(levelII).connect(output)

    // one oscillator: frequency from the shared pitch (times a ratio), detuned by the
    // spread (times -1, 0 or 1), a slow drift of its own and the shared vibrato
    const voice = (type, ratio, side, i, target) => {
        const osc = new OscillatorNode(context, { type, frequency: 0 })
        const scale = new GainNode(context, { gain: ratio })
        pitch.connect(scale).connect(osc.frequency)

        const offset = new GainNode(context, { gain: side })
        apart.connect(offset).connect(osc.detune)

        const lfo = new OscillatorNode(context, { frequency: 0.11 + i * 0.061 })
        const depth = new GainNode(context, { gain: 0 })
        wander.connect(depth.gain)
        lfo.connect(depth).connect(osc.detune)
        vibrato.connect(osc.detune)

        osc.connect(target)
        osc.start()
        lfo.start()
      }

    ;[-1, 0, 1].forEach((side, i) => voice('sawtooth', 1, side, i, high))
    voice('square', 1, -1.3, 3, lowII)
    voice('square', 1, 1.3, 4, lowII)
    voice('triangle', 0.5, 0, 5, lowII)

    this.frequency = range(pitch.offset, 20, 2000, frequency)
    this.spread = range(apart.offset, 0, 50, spread)
    this.drift = range(wander.offset, 0, 30, drift)
    this.cutoff = range(sweep.offset, 100, 8000, cutoff)
    this.layerMix = range(blend.offset, 0, 1, layerMix)

    this.#output = output
    Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true })
    Object.defineProperty(this, 'offset', { value: undefined })
  }

  connect(...args) {
    this.#output.connect(...args)
    return args[0]
  }

  disconnect(...args) {
    this.#output.disconnect(...args)
  }
}

/*
  Long reverb: the impulse response is generated from seeded noise.
  Decaying tail, darkening with time (air absorption), a few early reflections,
  and different noise in each channel so that it is wide.
 */
/** @tip Reverb */
class LongReverb extends GainNode {
  #output

  constructor(context, { seconds = 10, mix = 0.8, dry = 0.4, damping = 5000, gain = 1 } = {}) {
    super(context)

    const range = (param, min, max, value) => {
      for (const [key, v] of Object.entries({ minValue: min, maxValue: max, defaultValue: value }))
        Object.defineProperty(param, key, { value: v, enumerable: true })
      return param
    }

    const rate = context.sampleRate
    const length = Math.floor(rate * seconds)
    const impulse = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: rate })
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c)
      let seed = 12345 + c * 7919
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return (seed / 4294967296) * 2 - 1
      }
      const tau = seconds / 6.9 // 60 dB down after "seconds"
      let low = 0
      for (let i = 0; i < length; i++) {
        const t = i / rate
        const open = 0.5 * Math.exp(-t / 2.2) + 0.05 // the tail gets darker as it dies
        low += open * (rand() - low)
        data[i] = low * Math.exp(-t / tau) * Math.min(1, t / 0.03)
      }
      for (const [k, s] of [[0.011, 0.9], [0.019, -0.7], [0.031, 0.6], [0.047, -0.5], [0.067, 0.4]]) {
        data[Math.floor((k + c * 0.0017) * rate)] += s * 0.6
      }
    }

    const predelay = new DelayNode(context, { delayTime: 0.04 })
    const clean = new BiquadFilterNode(context, { type: 'highpass', frequency: 180, Q: 0.5 })
    const convolver = new ConvolverNode(context, { buffer: impulse })
    const soften = new BiquadFilterNode(context, { type: 'lowpass', frequency: damping, Q: 0.5 })
    const wet = new GainNode(context, { gain: mix })
    const direct = new GainNode(context, { gain: dry })
    const output = new GainNode(context, { gain })

    super.connect(predelay)
    predelay.connect(clean).connect(convolver).connect(soften).connect(wet).connect(output)
    super.connect(direct)
    direct.connect(output)

    this.mix = range(wet.gain, 0, 2, mix)
    this.dry = range(direct.gain, 0, 1, dry)
    this.damping = range(soften.frequency, 500, 16000, damping)

    this.#output = output
    Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true })
  }

  connect(...args) {
    this.#output.connect(...args)
    return args[0]
  }

  disconnect(...args) {
    this.#output.disconnect(...args)
  }
}

/*
  Patch and sequencing
 */
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)

// Four voices, from the lowest up. Layer I is stronger in the low ones.
const v1 = new Cs80Pad(ctx, { frequency: hz(50), layerMix: 0.35 })
const v2 = new Cs80Pad(ctx, { frequency: hz(57), layerMix: 0.45, spread: 11 })
const v3 = new Cs80Pad(ctx, { frequency: hz(60), layerMix: 0.55, spread: 10 })
const v4 = new Cs80Pad(ctx, { frequency: hz(64), layerMix: 0.65, spread: 12 })

const pan1 = new StereoPannerNode(ctx, { pan: -0.6 })
const pan2 = new StereoPannerNode(ctx, { pan: -0.2 })
const pan3 = new StereoPannerNode(ctx, { pan: 0.2 })
const pan4 = new StereoPannerNode(ctx, { pan: 0.6 })
const padBus = new GainNode(ctx, { gain: 1 })

const reverb = new LongReverb(ctx, { seconds: 10, mix: 0.8, dry: 0.4 })
const master = new GainNode(ctx, { gain: 1.9 })

v1.connect(pan1).connect(padBus)
v2.connect(pan2).connect(padBus)
v3.connect(pan3).connect(padBus)
v4.connect(pan4).connect(padBus)
padBus.connect(reverb)
reverb.connect(master)
master.connect(ctx.destination)

const chords = {
  Dm9: [50, 57, 60, 64],
  Bbmaj7: [46, 53, 57, 62],
  Gm7: [43, 53, 58, 62],
  Cmaj9: [48, 55, 59, 62],
  Fmaj7: [41, 57, 60, 64],
  Am7: [45, 55, 60, 64],
  Bbmaj7: [46, 57, 62, 65],
  A7sus4: [45, 55, 62, 64],
}

// Eight chords, 8 seconds each:
const sequence = ['Dm9', 'Bbmaj7', 'Gm7', 'Cmaj9', 'Fmaj7', 'Am7', 'Bbmaj7', 'A7sus4' ]

const SECONDS = 8
const LEVEL = 0.06
const voices = [v1, v2, v3, v4]

// Every chord: the voices glide to their new notes (each a little late, a little slower),
// and the filters swell open and close again.
let next = 0
let at = ctx.currentTime + 0.1
const schedule = () => {
  while (at < ctx.currentTime + 3) {
    const chordName = sequence[next % sequence.length]
    const chord = chords[chordName]
    setTimeout(() => {
      /** @info */
      console.info(chordName)
    }, (at - ctx.currentTime) * 1_000 + 300)
    voices.forEach((voice, i) => {
      const start = at + i * 0.15
      voice.frequency.setTargetAtTime(hz(chord[i]), start, 0.35 + i * 0.1)
      voice.cutoff.setValueAtTime(1000, at)
      voice.cutoff.linearRampToValueAtTime(2800, at + 3.5)
      voice.cutoff.linearRampToValueAtTime(1000, at + SECONDS)
    })
    next++
    at += SECONDS
  }
}

// a slow fade in
voices.forEach((voice) => {
  voice.gain.setValueAtTime(0, ctx.currentTime)
  voice.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 6)
})
schedule()
setInterval(schedule, 500)

/* @wada
{
  "tips": {
    "tip": {"text":"Chord","to":["info:info"]},
    "tip2": {"text":"Pan","to":["pan1","pan2","pan3","pan4"]},
    "tip3": {"text":"Bus","to":["padBus"]}
  }
}
*/