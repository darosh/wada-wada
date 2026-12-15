// Freeverb: a Schroeder/Moorer stereo reverb as an AudioWorklet.
//
// JavaScript port of Freeverb by Jezar at Dreampoint (June 2000),
// http://www.dreampoint.co.uk, released into the public domain.
// Tuning values come from the original tuning.h.
//
// Changes from the original:
//   - C++ classes comb, allpass and revmodel are an AudioWorkletProcessor and
//     two small classes; only the processreplace() path is ported.
//   - Parameters (roomsize, damp, wet, dry, width, freeze) are k-rate
//     AudioParams, all 0..1, with the original scaling. "mode" is called
//     "freeze" (>= 0.5 freezes the tail, as freezemode in the original).
//   - Delay lengths are scaled from 44.1 kHz to the context sample rate;
//     the original uses them unchanged.
//   - Defaults: roomsize 0.5, damp 0.5, wet 0.33, dry 0.4, width 1. The
//     original defaults to dry 0, which only lets the reverb through.
//   - undenormalise() on float bits is replaced by flushing |v| < 1e-20 to 0.
//   - Float32Array buffers as in the original; sums are doubles, since JS
//     has no single-precision arithmetic.
//   - mute() is not ported: the buffers start zeroed and are never cleared
//     afterwards, as in the original (it mutes only on construction).
//   - The input is read as mono or stereo (L + R summed, as the original does)
//     and a missing input is treated as silence.

const ctx = new AudioContext()

// Runs inside the AudioWorkletGlobalScope (sampleRate, AudioWorkletProcessor and
// registerProcessor are globals there). It is stringified, so it must not
// reference anything from the surrounding scope.
function freeverbWorklet() {
  const NUM_COMBS = 8
  const NUM_ALLPASSES = 4
  const FIXED_GAIN = 0.015
  const SCALE_WET = 3
  const SCALE_DRY = 2
  const SCALE_DAMP = 0.4
  const SCALE_ROOM = 0.28
  const OFFSET_ROOM = 0.7
  const FREEZE_MODE = 0.5
  const STEREO_SPREAD = 23

  // tunings for 44.1 kHz
  const COMB_TUNING = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
  const ALLPASS_TUNING = [556, 441, 341, 225]

  const scale = (n) => Math.max(1, Math.round((n * sampleRate) / 44100))
  const flush = (v) => (Math.abs(v) < 1e-20 ? 0 : v)

  class Comb {
    constructor(size) {
      this.buf = new Float32Array(size)
      this.size = size
      this.idx = 0
      this.store = 0
      this.feedback = 0
      this.damp1 = 0
      this.damp2 = 1
    }
    process(input) {
      const output = flush(this.buf[this.idx])
      this.store = flush(output * this.damp2 + this.store * this.damp1)
      this.buf[this.idx] = input + this.store * this.feedback
      if (++this.idx >= this.size) this.idx = 0
      return output
    }
  }

  class Allpass {
    constructor(size) {
      this.buf = new Float32Array(size)
      this.size = size
      this.idx = 0
      this.feedback = 0.5
    }
    process(input) {
      const bufout = flush(this.buf[this.idx])
      this.buf[this.idx] = input + bufout * this.feedback
      if (++this.idx >= this.size) this.idx = 0
      return -input + bufout
    }
  }

  class FreeverbProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      const k = 'k-rate'
      return [
        { name: 'roomsize', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: k },
        { name: 'damp', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: k },
        { name: 'wet', defaultValue: 1 / 3, minValue: 0, maxValue: 1, automationRate: k },
        { name: 'dry', defaultValue: 0.4, minValue: 0, maxValue: 1, automationRate: k },
        { name: 'width', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: k },
        { name: 'freeze', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: k },
      ]
    }

    constructor() {
      super()
      this.combL = COMB_TUNING.map((n) => new Comb(scale(n)))
      this.combR = COMB_TUNING.map((n) => new Comb(scale(n + STEREO_SPREAD)))
      this.allpassL = ALLPASS_TUNING.map((n) => new Allpass(scale(n)))
      this.allpassR = ALLPASS_TUNING.map((n) => new Allpass(scale(n + STEREO_SPREAD)))
      this.key = ''
      this.gain = FIXED_GAIN
      this.wet1 = 0
      this.wet2 = 0
      this.dry = 0
    }

    // recalculate internal values after a parameter change (revmodel::update)
    update(roomsize, damp, wet, dry, width, freeze) {
      const w = wet * SCALE_WET
      this.wet1 = w * (width / 2 + 0.5)
      this.wet2 = w * ((1 - width) / 2)
      this.dry = dry * SCALE_DRY

      let feedback, damping
      if (freeze >= FREEZE_MODE) {
        feedback = 1
        damping = 0
        this.gain = 0
      } else {
        feedback = roomsize * SCALE_ROOM + OFFSET_ROOM
        damping = damp * SCALE_DAMP
        this.gain = FIXED_GAIN
      }
      for (let i = 0; i < NUM_COMBS; i++) {
        for (const c of [this.combL[i], this.combR[i]]) {
          c.feedback = feedback
          c.damp1 = damping
          c.damp2 = 1 - damping
        }
      }
    }

    process(inputs, outputs, parameters) {
      const out = outputs[0]
      if (out.length === 0) return true
      const outL = out[0]
      const outR = out[1] || out[0]
      const inL = inputs[0] && inputs[0][0]
      const inR = (inputs[0] && inputs[0][1]) || inL

      const args = ['roomsize', 'damp', 'wet', 'dry', 'width', 'freeze'].map((n) => parameters[n][0])
      const key = args.join()
      if (key !== this.key) {
        this.key = key
        this.update(...args)
      }

      const { combL, combR, allpassL, allpassR, gain, wet1, wet2, dry } = this
      for (let n = 0; n < outL.length; n++) {
        const l = inL ? inL[n] : 0
        const r = inR ? inR[n] : 0
        const input = (l + r) * gain
        let sumL = 0
        let sumR = 0

        // comb filters in parallel
        for (let i = 0; i < NUM_COMBS; i++) {
          sumL += combL[i].process(input)
          sumR += combR[i].process(input)
        }
        // allpasses in series
        for (let i = 0; i < NUM_ALLPASSES; i++) {
          sumL = allpassL[i].process(sumL)
          sumR = allpassR[i].process(sumR)
        }

        outL[n] = sumL * wet1 + sumR * wet2 + l * dry
        outR[n] = sumR * wet1 + sumL * wet2 + r * dry
      }
      return true
    }
  }

  registerProcessor('freeverb-processor', FreeverbProcessor)
}

const url = URL.createObjectURL(
  new Blob([`(${freeverbWorklet})()`], { type: 'text/javascript' }),
)
await ctx.audioWorklet.addModule(url)
URL.revokeObjectURL(url)

const verb = new AudioWorkletNode(ctx, 'freeverb-processor', {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [2],
})

const p = verb.parameters
p.get('roomsize').value = 0.7  // 0..1, tail length
p.get('damp').value = 0.5      // 0..1, high-frequency loss in the tail
p.get('wet').value = 0.35      // 0..1
p.get('dry').value = 0.4       // 0..1
p.get('width').value = 1       // 0..1, stereo spread of the wet signal
p.get('freeze').value = 0      // 1 holds the current tail

// something short and percussive to hear the tail
const osc = new OscillatorNode(ctx, { type: 'triangle' })
const env = new GainNode(ctx, { gain: 0 })
const notes = [440, 554.37, 659.25, 880]
let t

for (let i = 0; i < 16; i++) {
  t = ctx.currentTime + 0.1 + i * 0.5
  osc.frequency.setValueAtTime(notes[i % notes.length], t)
  env.gain.setValueAtTime(0.4, t)
  env.gain
  env.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
}

env.gain.setValueAtTime(0, t + 0.16)

osc.connect(env).connect(verb).connect(ctx.destination)
osc.start()
