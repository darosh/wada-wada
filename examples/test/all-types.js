// Every type of node that can be added, in one small instrument.
//
// Sources:      OscillatorNode, ConstantSourceNode, AudioBufferSourceNode
// Effects:      BiquadFilterNode, IIRFilterNode, WaveShaperNode, DelayNode, ConvolverNode,
//               DynamicsCompressorNode, GainNode, StereoPannerNode, PannerNode
// Miscellaneous: ChannelSplitterNode, ChannelMergerNode, AnalyserNode, AudioWorkletNode,
//               a Web Audio Module (`shine`, a headless one made here, on the echo)
// Instruments:  an instrument (`playPluck`), a clip (`play`) and a keyboard (the layout block)
// Control:      a pad, a MIDI input, a MIDI output and a MIDI monitor, a Parameter slider
//               (the level of the voices), a Variable slider (the bits of the crusher) and
//               a tip that points at one of every kind of node
//
// The pluck plays from the clip and from the keys. The voices go through a filter that a
// slow oscillator and a constant move, a crusher, a soft clip and a DC blocker. A stereo
// echo and a small room are mixed in, and the air hisses behind them.

import { Clock, play } from 'https://darosh.github.io/wada-wada/runtime.min.js'
import { WebAudioModule, WamNode, initializeWamHost } from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

const ctx = new AudioContext()
await ctx.audioWorklet.addModule('crusher.js')

// ---- the voices: where the notes come in

const voices = new GainNode(ctx, { gain: 0.5 })

/**
 * A plucked string: a triangle that decays by itself, or when it is released.
 *
 * @instrument
 * @param {number} time       @time
 * @param {number} frequency  @hz
 * @param {number} [velocity] @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playPluck = (time, frequency, velocity = 0.8) => {
  const osc = new OscillatorNode(ctx, { type: 'triangle', frequency })
  const env = new GainNode(ctx, { gain: 0 })
  env.gain.setValueAtTime(0, time)
  env.gain.linearRampToValueAtTime(velocity, time + 0.01)
  env.gain.exponentialRampToValueAtTime(0.001, time + 2)
  osc.connect(env).connect(voices)
  osc.start(time)
  osc.stop(time + 2.1)
  return {
    release(when) {
      const end = Math.max(when, time + 0.02)
      env.gain.cancelAndHoldAtTime(end)
      env.gain.setTargetAtTime(0, end, 0.08)
    },
  }
}

// ---- the tone: a filter that moves

// the middle of the filter, and a slow wave around it
const cutoff = new ConstantSourceNode(ctx, { offset: 1800 })
const lfo = new OscillatorNode(ctx, { frequency: 0.2 })
const lfoDepth = new GainNode(ctx, { gain: 1200 })
const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 0, Q: 4 })

cutoff.connect(filter.frequency)
lfo.connect(lfoDepth).connect(filter.frequency)

// a bit of grit, then a soft clip, then the DC that these add is taken out
/** @slider 1 16 1 */
const bits = 8

const crusher = new AudioWorkletNode(ctx, 'crusher', { parameterData: { bits } })
const clip = new WaveShaperNode(ctx, { oversample: '2x' })
clip.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(3 * ((i * 2) / 1023 - 1)))
const blocker = new IIRFilterNode(ctx, { feedforward: [1, -1], feedback: [1, -0.995] })

voices.connect(filter).connect(crusher).connect(clip).connect(blocker)

// ---- the space: a stereo echo and a small room

const dry = new GainNode(ctx, { gain: 0.8 })
const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
const left = new DelayNode(ctx, { delayTime: 0.23 })
const right = new DelayNode(ctx, { delayTime: 0.31 })
const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
const echo = new GainNode(ctx, { gain: 0.35 })

// a Web Audio Module: a level that the app can move, which it shows as the parameter `level`
const [groupId] = await initializeWamHost(ctx)
class ShineNode extends WamNode {
  static async addModules(context, id) {
    await super.addModules(context, id)
    await context.audioWorklet.addModule('shine.js')
  }
}
class Shine extends WebAudioModule {
  _descriptor = { ...this._descriptor, identifier: 'wada.shine', name: 'Shine', vendor: 'wada' }
  async createAudioNode() {
    await ShineNode.addModules(this.audioContext, this.moduleId)
    const node = new ShineNode(this, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    await node._initialize()
    return node
  }
}
const shine = (await Shine.createInstance(groupId, ctx)).audioNode

// the room: noise that dies away in a second and a half
const room = new ConvolverNode(ctx, { normalize: true })
const impulse = new AudioBuffer({
  numberOfChannels: 2,
  length: Math.round(ctx.sampleRate * 1.5),
  sampleRate: ctx.sampleRate,
})
for (let c = 0; c < 2; c++) {
  const data = impulse.getChannelData(c)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
}
room.buffer = impulse
const wet = new GainNode(ctx, { gain: 0.3 })

blocker.connect(dry)
blocker.connect(split)
split.connect(left, 0)
split.connect(right, 1)
left.connect(merge, 0, 0)
right.connect(merge, 0, 1)
merge.connect(echo)
// the echoes come back into themselves
left.connect(right)
right.connect(left)
blocker.connect(room).connect(wet)

// ---- the air: noise that circles slowly around the head

const air = new AudioBufferSourceNode(ctx, { loop: true })
const noise = new AudioBuffer({ length: ctx.sampleRate * 2, sampleRate: ctx.sampleRate })
const samples = noise.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
air.buffer = noise
const hiss = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 6000 })
const level = new GainNode(ctx, { gain: 0.02 })
const around = new PannerNode(ctx, { panningModel: 'HRTF', positionX: -2, positionZ: 1 })
const sweep = new ConstantSourceNode(ctx, { offset: 0 })
sweep.offset.linearRampToValueAtTime(2, ctx.currentTime + 20)
sweep.connect(around.positionX)
air.connect(hiss).connect(level).connect(around)

// ---- the master: a gentle drift in the stereo field, a compressor, a scope

const mix = new GainNode(ctx)
const drift = new StereoPannerNode(ctx)
const drifter = new OscillatorNode(ctx, { frequency: 0.07 })
const driftDepth = new GainNode(ctx, { gain: 0.4 })
drifter.connect(driftDepth).connect(drift.pan)

const compressor = new DynamicsCompressorNode(ctx, { threshold: -18, ratio: 4, knee: 12 })
const scope = new AnalyserNode(ctx, { fftSize: 2048 })

dry.connect(mix)
echo.connect(shine).connect(mix)
wet.connect(mix)
around.connect(mix)
mix.connect(drift).connect(compressor).connect(scope).connect(ctx.destination)

for (const source of [cutoff, lfo, air, sweep, drifter]) source.start()

// ---- the clip: one note of the pluck for each step, the tempo is a bar in eight seconds

const clock = new Clock(ctx, { cps: 0.125 })
play('<[c4 e4 g4 b4 g4 e4 c4 ~] [a3 c4 e4 g4 e4 c4 a3 ~]>', playPluck, {
  clock,
  name: 'arpeggio',
})

/// crusher.js

// Fewer bits for the sample: a coarse step in the place of a smooth wave.
class CrusherProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'bits', defaultValue: 8, minValue: 1, maxValue: 16 }]
  }

  process(inputs, outputs, parameters) {
    const steps = 2 ** (parameters.bits[0] - 1)
    inputs[0].forEach((channel, c) => {
      for (let i = 0; i < channel.length; i++) {
        outputs[0][c][i] = Math.round(channel[i] * steps) / steps
      }
    })
    return true
  }
}

registerProcessor('crusher', CrusherProcessor)

/// shine.js

// A module: its parameters are its own, and are told to the host by their names.
const { WamProcessor, WamParameterInfo } = globalThis.webAudioModules.getModuleScope('wada.shine')
class ShineProcessor extends WamProcessor {
  _generateWamParameterInfo() {
    return {
      level: new WamParameterInfo('level', { label: 'Level', defaultValue: 1, minValue: 0, maxValue: 1 }),
    }
  }

  _process(start, end, inputs, outputs) {
    const level = this._parameterState.level.value
    inputs[0]?.forEach((channel, c) => {
      for (let i = start; i < end; i++) outputs[0][c][i] = channel[i] * level
    })
    return true
  }
}

registerProcessor('wada.shine', ShineProcessor)

/* @wada
{
  "keyboards": { "keys": { "instruments": ["playPluck", "midiout:out", "monitor:view"] } },
  "pads": { "gate": { "pitch": 60, "instruments": ["playPluck"] } },
  "midi": { "in": { "instruments": ["playPluck", "midiout:out", "monitor:view"] } },
  "midiOut": { "out": {} },
  "monitors": { "view": {} },
  "sliders": { "level": { "to": "voices", "param": "gain", "min": 0, "max": 1 } },
  "tips": {
    "tour": {
      "text": "A tip can be about any node",
      "to": [
        "voices", "cutoff", "air", "filter", "blocker", "clip", "left", "room", "split", "merge",
        "scope", "crusher", "shine", "around", "drift", "compressor",
        "instrument:playPluck", "keyboard:keys", "pad:gate", "midi:in", "midiout:out",
        "monitor:view", "slider:level", "slider:bits"
      ]
    }
  }
}
*/
