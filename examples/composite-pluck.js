/*
  A composite source: one plucked note, made of built-in nodes, that behaves as one.
  It extends ConstantSourceNode, so it is a real AudioNode with no input port: it
  only has an output, which is redirected to the last node inside.

  Press C for collapsed view.
*/

const waves = [
  [0, 1, 0, 0.111],
  [0, 0.558, 0.801, 1, 0.116],
  [0, 1, 0.36, 0.18, 0.09],
  [0, 1, 0.171, 0.069],
]

/** Reports the range and default a param is meant to be used with. The param stays a real, connectable AudioParam. */
function range(param, min, max, value) {
  Object.defineProperty(param, 'minValue', { value: min, enumerable: true })
  Object.defineProperty(param, 'maxValue', { value: max, enumerable: true })
  Object.defineProperty(param, 'defaultValue', { value, enumerable: true })
  return param
}

class WaveSynth extends ConstantSourceNode {
  #output

  /**
   * @param {BaseAudioContext} context
   * @param {object} options
   * @param {number[]} options.wave  harmonics (`imag`) of the wave, see PeriodicWave
   * @param {number} options.frequency  Hz
   * @param {number} options.time  when it starts
   * @param {number} [options.velocity]  0..1
   * @param {number} [options.brightness]  times the pitch that the filter opens to at the pluck
   * @param {number} [options.body]  times the pitch that the filter falls to as the note rings
   * @param {number} [options.decay]  seconds the note takes to die away
   */
  constructor(
    context,
    { wave, frequency, time, velocity = 0.8, brightness = 10, body = 2, decay = 0.6, gain = 0.3 },
  ) {
    super(context)

    // inner chain: osc -> filter -> amp -> output
    const osc = new OscillatorNode(context, {
      frequency,
      periodicWave: new PeriodicWave(context, { imag: wave }),
    })
    const filter = new BiquadFilterNode(context, { type: 'lowpass', Q: 3 })
    const amp = new GainNode(context, { gain: 0 })
    const output = new GainNode(context, { gain })
    osc.connect(filter).connect(amp).connect(output)
    this.#output = output

    // Filter envelope, tracking the key: it opens to a multiple of the pitch and
    // closes to a smaller one, so every note has the same shape of pluck
    filter.frequency.setValueAtTime(Math.min(frequency * brightness, 18000), time)
    filter.frequency.setTargetAtTime(frequency * body, time, decay * 0.2)

    // Amplitude envelope: a short ramp up (no click), then an exponential decay
    amp.gain.setValueAtTime(0, time)
    amp.gain.linearRampToValueAtTime(velocity, time + 0.004)
    amp.gain.setTargetAtTime(0, time + 0.004, decay * 0.5)

    // it dies away by itself, and is taken apart when it has
    osc.start(time)
    osc.stop(time + decay * 5)
    osc.onended = () => output.disconnect()

    // params the app can see: own enumerable properties holding AudioParams
    this.frequency = osc.frequency
    this.detune = osc.detune
    this.resonance = filter.Q
    this.gain = output.gain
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

// C major, from c3 to c5 (MIDI 48 to 72): c e g
const chord = [52, 55, 60, 64, 67, 72]
const gaps = [0.2, 0.3, 0.4]
const toHz = (midi) => 440 * 2 ** ((midi - 69) / 12)
const pick = (list) => list[Math.floor(Math.random() * list.length)]

// A note is chosen when it is scheduled, never the one just played
let last
let next = context.currentTime + 0.1
setInterval(() => {
  while (next < context.currentTime + 0.2) {
    const midi = pick(chord.filter((n) => n !== last))
    const note = new WaveSynth(context, {
      wave: waves[Math.floor(Math.random() * waves.length)],
      frequency: toHz(midi),
      time: next })
    note.connect(context.destination)
    last = midi
    next += pick(gaps)
  }
}, 50)
