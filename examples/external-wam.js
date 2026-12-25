// Web Audio Modules (WAM) usage example: a synth and an effect as WAMs, headless

// A WAM is a plugin for the Web Audio API: a `WebAudioModule` (the factory) that makes a `WamNode`
// (an AudioWorkletNode that takes MIDI and automation events), with its processor in the worklet.
// Real plugins (https://github.com/webaudiomodules/wam-examples) are loaded by `import(url)` from
// their own host. A host outside the security policy (Settings > Security policy) is asked about
// before the script runs: allow it once, or add its line to the policy. The plugins that are on npm
// (burns-audio-wam) are webpack `eval` builds, which the sandbox's CSP refuses whatever the policy.
// So the plugins here are written in the script, on the SDK, which is an ES module without eval.
import {
  WebAudioModule,
  WamNode,
  initializeWamHost,
} from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

const ctx = new AudioContext()

// The host: puts WamEnv and a WamGroup in the worklet scope. The group's key lets plugins of the
// host find each other and the host's events. Plugins are made with the group id.
const [groupId] = await initializeWamHost(ctx)

// The processors are files of their own (below): they run in the AudioWorkletGlobalScope, which
// the sandbox does not trace, and where nothing of this file exists. `WamNode.addModules` puts the
// SDK's `WamProcessor` in the scope of the module, and a file then extends it.
// Each file is loaded with `addModule`, and registers a processor named by the id of its module.
const SYNTH = 'wada.example.sine'
const TREMOLO = 'wada.example.tremolo'

// The node: the SDK's WamNode is an AudioWorkletNode, so it connects like any other.
class SynthNode extends WamNode {
  static async addModules(context, moduleId) {
    await super.addModules(context, moduleId)
    await context.audioWorklet.addModule('wam-synth.js')
  }
}
class TremoloNode extends WamNode {
  static async addModules(context, moduleId) {
    await super.addModules(context, moduleId)
    await context.audioWorklet.addModule('wam-tremolo.js')
  }
}

// The module: describes the plugin and makes its node. The descriptor is set here, where a real
// plugin has a descriptor.json next to it (which `_loadDescriptor` would fetch: not from the sandbox).
class SynthModule extends WebAudioModule {
  _descriptor = {
    ...this._descriptor,
    identifier: SYNTH,
    name: 'SineSynth',
    vendor: 'wada',
    isInstrument: true,
    hasAudioInput: false,
    hasMidiInput: true,
  }
  async createAudioNode(initialState) {
    await SynthNode.addModules(this.audioContext, this.moduleId)
    const node = new SynthNode(this, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    await node._initialize()
    if (initialState) node.setState(initialState)
    return node
  }
}
class TremoloModule extends WebAudioModule {
  _descriptor = { ...this._descriptor, identifier: TREMOLO, name: 'Tremolo', vendor: 'wada' }
  async createAudioNode(initialState) {
    await TremoloNode.addModules(this.audioContext, this.moduleId)
    const node = new TremoloNode(this, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    await node._initialize()
    if (initialState) node.setState(initialState)
    return node
  }
}

const synth = await SynthModule.createInstance(groupId, ctx)
const tremolo = await TremoloModule.createInstance(groupId, ctx)

// The graph: WAM nodes among the others. `audioNode` is the WamNode.
const master = new GainNode(ctx, { gain: 0.8 })
synth.audioNode.connect(tremolo.audioNode)
tremolo.audioNode.connect(master)
master.connect(ctx.destination)

// MIDI as WAM events, scheduled in the time of the context: a note on, and its note off.
const chord = [57, 60, 64, 67]
const play = (note, time, length) => {
  synth.audioNode.scheduleEvents(
    { type: 'wam-midi', time, data: { bytes: [0x90, note, 100] } },
    { type: 'wam-midi', time: time + length, data: { bytes: [0x80, note, 0] } },
  )
}
setInterval(() => {
  const now = ctx.currentTime + 0.05
  chord.forEach((note, i) => play(note, now + i * 0.25, 0.9))
}, 2000)

/// wam-synth.js
const moduleId = 'wada.example.sine'
const { WamProcessor } = globalThis.webAudioModules.getModuleScope(moduleId)

class SynthProcessor extends WamProcessor {
  constructor(options) {
    super(options)
    this.voices = new Map() // note -> { phase, step, gain }
  }
  // a note on or off, from a `wam-midi` event
  _onMidi({ bytes: [status, note, velocity] }) {
    const kind = status & 0xf0
    if (kind === 0x90 && velocity > 0) {
      const hz = 440 * 2 ** ((note - 69) / 12)
      this.voices.set(note, { phase: 0, step: hz / sampleRate, gain: velocity / 127 })
    } else if (kind === 0x80 || kind === 0x90) {
      this.voices.delete(note)
    }
  }
  _process(start, end, _inputs, outputs) {
    const out = outputs[0]
    for (let i = start; i < end; i++) {
      let sample = 0
      for (const voice of this.voices.values()) {
        sample += Math.sin(voice.phase * 2 * Math.PI) * voice.gain * 0.2
        voice.phase = (voice.phase + voice.step) % 1
      }
      for (const channel of out) channel[i] = sample
    }
    return true
  }
}
registerProcessor(moduleId, SynthProcessor)

/// wam-tremolo.js
const moduleId = 'wada.example.tremolo'
const { WamProcessor } = globalThis.webAudioModules.getModuleScope(moduleId)

class TremoloProcessor extends WamProcessor {
  constructor(options) {
    super(options)
    this.phase = 0
  }
  _process(start, end, inputs, outputs) {
    const input = inputs[0]
    const output = outputs[0]
    for (let i = start; i < end; i++) {
      const level = 0.6 + 0.4 * Math.sin(this.phase * 2 * Math.PI)
      this.phase = (this.phase + 5 / sampleRate) % 1
      for (let c = 0; c < output.length; c++) output[c][i] = (input[c]?.[i] ?? 0) * level
    }
    return true
  }
}
registerProcessor(moduleId, TremoloProcessor)
