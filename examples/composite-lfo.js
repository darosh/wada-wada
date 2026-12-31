/*
  Generic signal-math composites, used to shape LFOs.
  Each one is a few built-in nodes that behave as one. They extend GainNode, so whatever
  connects *to* the node reaches its input, and only the output is redirected.

  Affine    out = in * scale + offset      (bipolar -1..1 to 0..1, depth, floor)
  Multiply  out = in * b                   (b is a param: connect a second signal to it)
  Rectify   out = |in|                     (doubles the rate, sharp bounce at zero)
  Steps     out = in, quantized to n levels

  Three sources play a C major chord (c4 e4 g4). Each has its own LFO on its amp:
    c4  rectified sine                    a bouncing pulse
    e4  sine * slower sine                a swell that pinches and returns
    g4  two sines summed, then quantized  a stepped pattern that drifts

  Press C for collapsed view.
  Press L for custom labels (@label).
*/

/** Reports the range and default a param is meant to be used with. The param stays a real, connectable AudioParam. */
function range(param, min, max, value) {
  Object.defineProperty(param, 'minValue', { value: min, enumerable: true })
  Object.defineProperty(param, 'maxValue', { value: max, enumerable: true })
  Object.defineProperty(param, 'defaultValue', { value, enumerable: true })
  return param
}

const wire = (node, target) => GainNode.prototype.connect.call(node, target)

class Composite extends GainNode {
  #output

  constructor(context, output) {
    super(context)
    this.#output = output
  }

  connect(...args) {
    this.#output.connect(...args)
    return args[0]
  }

  disconnect(...args) {
    this.#output.disconnect(...args)
  }
}

/** @label ax+b */
class Affine extends Composite {
  constructor(context, { scale = 1, offset = 0 } = {}) {
    // this (input) -> scaled -> sum, and a constant -> sum
    const sum = new GainNode(context)
    super(context, sum)
    const scaled = new GainNode(context, { gain: scale })
    const constant = new ConstantSourceNode(context, { offset })
    wire(this, scaled)
    scaled.connect(sum)
    constant.connect(sum)
    constant.start()

    this.scale = range(scaled.gain, -4, 4, 1)
    this.offset = range(constant.offset, -4, 4, 0)
  }
}

/** @label a×b */
class Multiply extends Composite {
  constructor(context, { b = 0 } = {}) {
    // this (input a) -> product, whose gain is the second signal
    const product = new GainNode(context, { gain: b })
    super(context, product)
    wire(this, product)

    this.b = range(product.gain, -1, 1, 0)
  }
}

class Shaper extends Composite {
  constructor(context, curve) {
    const shaper = new WaveShaperNode(context, { curve })
    super(context, shaper)
    wire(this, shaper)
  }
}

/**
 * |x| over -1..1
 * @label |x|
 */
class Rectify extends Shaper {
  constructor(context) {
    const points = 2049
    super(
      context,
      Float32Array.from({ length: points }, (_, i) => Math.abs((i / (points - 1)) * 2 - 1)),
    )
  }
}

/**
 * -1..1 cut into `levels` equal bands, each held at its own value ⌊(l-1)x⌋/(x-1)
 * @label STEP
 */
class Steps extends Shaper {
  constructor(context, { levels = 5 } = {}) {
    const points = 2049
    super(
      context,
      Float32Array.from({ length: points }, (_, i) => {
        const x = (i / (points - 1)) * 2 - 1
        const band = Math.min(levels - 1, Math.floor(((x + 1) / 2) * levels))
        return (band / (levels - 1)) * 2 - 1
      }),
    )
  }
}

const context = new AudioContext()

const sine = (frequency) => {
  const lfo = new OscillatorNode(context, { frequency })
  lfo.start()
  return lfo
}

// the three LFOs, each ends 0..1 so it can drive an amp whose own gain is 0

// 1. rectified sine: 0.4 Hz sine, folded up, pulses at 0.8 Hz
const pulse = new Rectify(context)
const pulseLevel = new Affine(context, { scale: 0.9, offset: 0.1 })
sine(0.4).connect(pulse)
pulse.connect(pulseLevel)

// 2. product of two sines: 0.5 Hz times 0.15 Hz, mapped to 0..1
const swell = new Multiply(context)
const swellLevel = new Affine(context, { scale: 0.5, offset: 0.5 })
sine(0.5).connect(swell)
sine(0.15).connect(swell.b)
swell.connect(swellLevel)

// 3. sum of two sines, scaled back to -1..1, cut into 5 steps, mapped to 0..1
const mix = new Affine(context, { scale: 0.5 })
const steps = new Steps(context, { levels: 5 })
const stepsLevel = new Affine(context, { scale: 0.5, offset: 0.5 })
sine(0.3).connect(mix)
sine(0.7).connect(mix)
mix.connect(steps)
steps.connect(stepsLevel)

// the voices
const master = new GainNode(context, { gain: 0.25 })
master.connect(context.destination)

function voice(frequency, type, lfo) {
  const osc = new OscillatorNode(context, { type, frequency })
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1800 })
  const amp = new GainNode(context, { gain: 0 })
  osc.connect(filter).connect(amp).connect(master)
  lfo.connect(amp.gain)
  osc.start()
}

voice(261.63, 'sawtooth', pulseLevel) // c4
voice(329.63, 'triangle', swellLevel) // e4
voice(392.0, 'sawtooth', stepsLevel) // g4
