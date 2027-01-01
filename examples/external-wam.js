/*
  Synth and a Tremolo written as Web Audio Modules (WAM).
  Click on WAM node opens its GUI and its Save button writes the state into the code.
  @instrument annotation is used for keyboard/MIDI bridge.
*/

import {
  WebAudioModule,
  WamNode,
  initializeWamHost,
} from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'

import { wamParam } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

const ctx = new AudioContext()

const [groupId] = await initializeWamHost(ctx)

// The processors are the files below: they run in the worklet, where nothing of this file exists
const SYNTH = 'wada.example.sine'
const TREMOLO = 'wada.example.tremolo'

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

// The GUI is a DOM element: a list of the choices of `preset`, which follows the parameter when it is set elsewhere
async function presetGui(module, title) {
  const node = module.audioNode
  const { preset } = await node.getParameterInfo()
  const box = document.createElement('div')
  box.style.cssText =
    'display:flex;gap:10px;align-items:center;padding:10px 12px;font:13px system-ui;background:#1d1d27;color:#ddd'
  const label = Object.assign(document.createElement('span'), { textContent: title })
  const select = document.createElement('select')
  for (const name of preset.choices) select.add(new Option(name))
  select.onchange = () =>
    node.setParameterValues({
      preset: { id: 'preset', value: select.selectedIndex, normalized: false },
    })
  const show = async () => {
    const { preset } = await node.getParameterValues(false, 'preset')
    if (document.activeElement !== select) select.selectedIndex = preset.value
  }
  box.append(label, select)
  await show()
  box.dataset.timer = setInterval(() => show().catch(() => {}), 250)
  return box
}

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
    if (initialState) await node.setState(initialState)
    return node
  }
  createGui() {
    return presetGui(this, 'SineSynth')
  }
  destroyGui(gui) {
    clearInterval(Number(gui.dataset.timer))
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
    if (initialState) await node.setState(initialState)
    return node
  }
}

const synth = await SynthModule.createInstance(groupId, ctx)
const tremolo = await TremoloModule.createInstance(groupId, ctx)

// `audioNode` is the WamNode: it connects like any other node
const master = new GainNode(ctx, { gain: 0.8 })
synth.audioNode.connect(tremolo.audioNode)
tremolo.audioNode.connect(master)
master.connect(ctx.destination)

// A module's parameter is not an AudioParam: `wamParam` makes one, so the LFO sweeps the speed 3 ± 2 Hz
const speed = wamParam(tremolo.audioNode, 'speed')
speed.value = 3
const sweep = new OscillatorNode(ctx, { frequency: 0.2 })
const sweepDepth = new GainNode(ctx, { gain: 2 })
sweep.connect(sweepDepth)
sweepDepth.connect(speed)
sweep.start()

// Notes are `wam-midi` events, timed by the context; the keyboard calls `release` when the key is let go
/**
 * @instrument
 * @param {number} time  @time
 * @param {number} note  @midi
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playSynth = (time, note, velocity = 0.8) => {
  synth.audioNode.scheduleEvents({
    type: 'wam-midi',
    time,
    data: { bytes: [0x90, note, Math.round(velocity * 127)] },
  })
  return {
    release: (when) =>
      synth.audioNode.scheduleEvents({
        type: 'wam-midi',
        time: Math.max(when, time),
        data: { bytes: [0x80, note, 0] },
      }),
  }
}

const chord = [57, 60, 64, 67]

setInterval(() => {
  const now = ctx.currentTime + 0.05
  chord.forEach((note, i) => playSynth(now + i * 0.25, note).release(now + i * 0.25 + 0.9))
}, 2000)

/// wam-synth.js

const moduleId = 'wada.example.sine'
const { WamProcessor, WamParameterInfo } = globalThis.webAudioModules.getModuleScope(moduleId)

/** One turn of a wave, by its number in the choice: sine, triangle, saw, square. */
const wavesOf = (shape, phase) =>
  shape === 1
    ? 4 * Math.abs(phase - 0.5) - 1
    : shape === 2
      ? 2 * phase - 1
      : shape === 3
        ? phase < 0.5
          ? 1
          : -1
        : Math.sin(phase * 2 * Math.PI)

// A preset is a choice parameter; `edited` is for values that match none of them
const PRESETS = [
  { name: 'Sine, open', values: { wave: 0, cutoff: 8000 } },
  { name: 'Saw, dark', values: { wave: 2, cutoff: 600 } },
  { name: 'Square, mid', values: { wave: 3, cutoff: 1800 } },
]

class SynthProcessor extends WamProcessor {
  constructor(options) {
    super(options)
    // notes ramp in and out, as a cut at a sample other than a zero crossing clicks
    this.voices = new Map()
    this.attack = 1 / (0.005 * sampleRate)
    this.release = 1 / (0.12 * sampleRate)
    this.low = 0 // the state of the lowpass
  }
  // Several values at once: the preset first, the others over it, then `preset` is what matches, or `edited`
  _setParameterValues(updates, interpolate) {
    const { preset, ...others } = updates
    const set = (id, value) => this._parameterState[id] && this._setParameterValue({ id, value, normalized: false }, interpolate)
    if (preset) {
      this._setParameterValue(preset, interpolate)
      const chosen = PRESETS[this._parameterState.preset.value]
      for (const [id, value] of Object.entries(chosen?.values ?? {})) set(id, value)
    }
    super._setParameterValues(others, interpolate)
    const at = PRESETS.findIndex(({ values }) =>
      Object.entries(values).every(([id, value]) => Math.abs(this._parameterState[id].value - value) < 1e-3),
    )
    set('preset', at < 0 ? PRESETS.length : at)
  }

  _generateWamParameterInfo() {
    return {
      preset: new WamParameterInfo('preset', {
        type: 'choice',
        label: 'Preset',
        choices: [...PRESETS.map((p) => p.name), 'edited'],
        defaultValue: 0,
      }),
      wave: new WamParameterInfo('wave', {
        type: 'choice',
        label: 'Wave',
        choices: ['sine', 'triangle', 'saw', 'square'],
        defaultValue: 0,
      }),
      cutoff: new WamParameterInfo('cutoff', {
        label: 'Cutoff',
        defaultValue: 8000,
        minValue: 100,
        maxValue: 12000,
        units: 'Hz',
      }),
    }
  }
  // a note on or off, from a `wam-midi` event
  _onMidi({ bytes: [status, note, velocity] }) {
    const kind = status & 0xf0
    if (kind === 0x90 && velocity > 0) {
      const hz = 440 * 2 ** ((note - 69) / 12)
      this.voices.set(note, { phase: 0, step: hz / sampleRate, gain: velocity / 127, level: 0, held: true })
    } else if (kind === 0x80 || kind === 0x90) {
      const voice = this.voices.get(note)
      if (voice) voice.held = false
    }
  }
  _process(start, end, _inputs, outputs) {
    const out = outputs[0]
    const { wave, cutoff } = this._parameterInterpolators
    for (let i = start; i < end; i++) {
      let sample = 0
      const shape = Math.round(wave.values[i])
      for (const [note, voice] of this.voices) {
        voice.level = voice.held
          ? Math.min(1, voice.level + this.attack)
          : Math.max(0, voice.level - this.release)
        sample += wavesOf(shape, voice.phase) * voice.gain * voice.level * 0.2
        voice.phase = (voice.phase + voice.step) % 1
        if (!voice.held && voice.level === 0) this.voices.delete(note)
      }
      // one pole, which lets through what is under the cutoff
      this.low += (1 - Math.exp((-2 * Math.PI * cutoff.values[i]) / sampleRate)) * (sample - this.low)
      for (const channel of out) channel[i] = this.low
    }
    return true
  }
}

registerProcessor(moduleId, SynthProcessor)

/// wam-tremolo.js

const moduleId = 'wada.example.tremolo'
const { WamProcessor, WamParameterInfo } = globalThis.webAudioModules.getModuleScope(moduleId)

const PRESETS = [
  { name: 'Gentle', values: { depth: 0.25, speed: 3 } },
  { name: 'Wobble', values: { depth: 0.6, speed: 6 } },
  { name: 'Chop', values: { depth: 1, speed: 10 } },
]

class TremoloProcessor extends WamProcessor {
  constructor(options) {
    super(options)
    this.phase = 0
  }
  // Several values at once: the preset first, the others over it, then `preset` is what matches, or `edited`
  _setParameterValues(updates, interpolate) {
    const { preset, ...others } = updates
    const set = (id, value) => this._parameterState[id] && this._setParameterValue({ id, value, normalized: false }, interpolate)
    if (preset) {
      this._setParameterValue(preset, interpolate)
      const chosen = PRESETS[this._parameterState.preset.value]
      for (const [id, value] of Object.entries(chosen?.values ?? {})) set(id, value)
    }
    super._setParameterValues(others, interpolate)
    const at = PRESETS.findIndex(({ values }) =>
      Object.entries(values).every(([id, value]) => Math.abs(this._parameterState[id].value - value) < 1e-3),
    )
    set('preset', at < 0 ? PRESETS.length : at)
  }
  _generateWamParameterInfo() {
    return {
      preset: new WamParameterInfo('preset', {
        type: 'choice',
        label: 'Preset',
        choices: [...PRESETS.map((p) => p.name), 'edited'],
        defaultValue: 0,
      }),
      depth: new WamParameterInfo('depth', { label: 'Depth', defaultValue: 0.25 }),
      speed: new WamParameterInfo('speed', {
        label: 'Speed',
        defaultValue: 3,
        minValue: 0.1,
        maxValue: 12,
        units: 'Hz',
      }),
    }
  }
  _process(start, end, inputs, outputs) {
    const input = inputs[0]
    const output = outputs[0]
    const { depth, speed } = this._parameterInterpolators
    for (let i = start; i < end; i++) {
      const level = 1 - depth.values[i] * (0.5 - 0.5 * Math.sin(this.phase * 2 * Math.PI))
      this.phase = (this.phase + speed.values[i] / sampleRate) % 1
      for (let c = 0; c < output.length; c++) output[c][i] = (input[c]?.[i] ?? 0) * level
    }
    return true
  }
}

registerProcessor(moduleId, TremoloProcessor)

/* @wada
{
  "keyboards": {
    "keys": {"instruments":["playSynth"]}
  }
}
*/
