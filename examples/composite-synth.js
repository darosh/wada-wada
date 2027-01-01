/*
  A composite source: a supersaw, three saws a little apart in pitch, each of which wanders,
  made of built-in nodes, that behaves as one.
  It extends ConstantSourceNode, so it is a real AudioNode with no input port: it
  only has an output, which is redirected to the last node inside.

  Press C for collapsed view.
*/

class SuperSaw extends ConstantSourceNode {
  #output

  constructor(context, { frequency = 220, spread = 8, drift = 6, gain = 0.2 } = {}) {
    super(context);

    // reports the range and default of a param, which stays a real, connectable one
    const range = (param, min, max, value) => {
      for (const [key, v] of Object.entries({ minValue: min, maxValue: max, defaultValue: value }))
        Object.defineProperty(param, key, { value: v, enumerable: true });
      return param;
    };

    // one param that drives many: a constant source feeds the same value to each oscillator
    // (their own frequency is 0, so the two add up); the spread and drift work the same way
    const pitch = new ConstantSourceNode(context, { offset: frequency });
    const apart = new ConstantSourceNode(context, { offset: spread });
    const wander = new ConstantSourceNode(context, { offset: drift });
    const output = new GainNode(context, { gain });
    pitch.start();
    apart.start();
    wander.start();

    // three voices: below, on, and above the pitch
    [-1, 0, 1].forEach((side, i) => {
      const osc = new OscillatorNode(context, { type: 'sawtooth', frequency: 0 });
      pitch.connect(osc.frequency);

      // detune is in cents: the spread, times -1, 0 or 1
      const offset = new GainNode(context, { gain: side });
      apart.connect(offset).connect(osc.detune);

      // the drift: a slow sine, each at its own rate so that they never line up again,
      // scaled by the drift param
      const lfo = new OscillatorNode(context, { frequency: 0.13 + i * 0.07 });
      const depth = new GainNode(context, { gain: 0 });
      wander.connect(depth.gain);
      lfo.connect(depth).connect(osc.detune);

      osc.connect(output);
      osc.start();
      lfo.start();
    });
    this.#output = output;

    // what shows as its parameters: properties that are AudioParams
    this.frequency = range(pitch.offset, 20, 2000, 220);
    this.spread = range(apart.offset, 0, 50, 8);
    this.drift = range(wander.offset, 0, 50, 6);
    // the level of the whole node, in place of the offset of the constant
    Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true });
    // the offset of the constant does nothing here: a property of its own that is not listed hides it
    Object.defineProperty(this, 'offset', { value: undefined });
  }

  // connecting from it connects from its last node
  connect(...args) {
    this.#output.connect(...args);
    return args[0];
  }

  disconnect(...args) {
    this.#output.disconnect(...args);
  }
}

const context = new AudioContext()

const saw = new SuperSaw(context, { frequency: 110, spread: 12, drift: 8, gain: 0.2 })
saw.connect(context.destination)
