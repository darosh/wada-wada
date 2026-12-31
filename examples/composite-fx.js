/*
  A composite node: several built-in nodes that behave as one.
  It extends GainNode, so it is a real AudioNode: whatever connects *to* it
  reaches its own input, with no prototype patching. Only the output is
  redirected, to a final gain that is also the mix level of the whole node.

  Press C for collapsed view.
*/

/* Reports the range and default a param is meant to be used with. The param stays a real, connectable AudioParam. */
function range(param, min, max, value) {
  Object.defineProperty(param, 'minValue', { value: min, enumerable: true })
  Object.defineProperty(param, 'maxValue', { value: max, enumerable: true })
  Object.defineProperty(param, 'defaultValue', { value, enumerable: true })
  return param
}

class Tremolo extends GainNode {
  #output

  constructor(context, { rate = 5, depth = 0.5, gain = 1 } = {}) {
    super(context)

    // inner chain: this (input) -> amp -> output
    // amp's gain = 1 - depth/2 + depth/2 * lfo, so it swings between 1 - depth and 1
    const amp = new GainNode(context, { gain: 1 })
    const output = new GainNode(context, { gain })
    const lfo = new OscillatorNode(context, { frequency: rate })
    const level = new ConstantSourceNode(context, { offset: depth })
    const half = new GainNode(context, { gain: 0.5 })
    const swing = new GainNode(context, { gain: 0 })
    const lower = new GainNode(context, { gain: -1 })
    level.connect(half)
    half.connect(swing.gain)
    half.connect(lower).connect(amp.gain)
    lfo.connect(swing).connect(amp.gain)
    lfo.start()
    level.start()

    super.connect(amp)
    amp.connect(output)
    this.#output = output

    // params the app can see: own enumerable properties holding AudioParams
    this.rate = range(lfo.frequency, 0.1, 20, 5)
    this.depth = range(level.offset, 0, 1, 0.5)
    // the mix level of the whole node, in place of the gain of its input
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

const context = new AudioContext()
const osc = new OscillatorNode(context, { type: 'sawtooth', frequency: 220 })
const tremolo = new Tremolo(context, { rate: 6, depth: 0.7, gain: .3 })

osc.connect(tremolo)
tremolo.connect(context.destination)
osc.start()
