/*
  A Web Audio Module that follows a transport. `followWam` tells the module (`wam-transport` events of the WAM spec) where the
  transport is: its bar, when the bar began, the tempo, the signature, and whether it plays. This module is a pulse: a click on each
  beat, a higher one on the first of a bar, from that alone. It is silent while the transport is stopped, and its beats are those of
  the transport: change the tempo of the node while it plays, stop it, start it again.

  The module is the second file of this one (`/// wam-pulse.js`), made here so that nothing is fetched for it.
*/

import {
  WebAudioModule,
  WamNode,
  initializeWamHost,
} from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js'
import { createTransport } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
import { followWam } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

const ctx = new AudioContext()
const [groupId] = await initializeWamHost(ctx)

/** @transport */
const transport = createTransport(ctx, { bpm: 100, signature: [4, 4] })

const PULSE = 'wada.example.pulse'

class PulseNode extends WamNode {
  static async addModules(context, moduleId) {
    await super.addModules(context, moduleId)
    await context.audioWorklet.addModule('wam-pulse.js')
  }
}

class PulseModule extends WebAudioModule {
  _descriptor = {
    ...this._descriptor,
    identifier: PULSE,
    name: 'Pulse',
    vendor: 'wada',
    isInstrument: true,
    hasAudioInput: false,
  }
  async createAudioNode(initialState) {
    await PulseNode.addModules(this.audioContext, this.moduleId)
    const node = new PulseNode(this, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    await node._initialize()
    if (initialState) await node.setState(initialState)
    return node
  }
}

const pulse = await PulseModule.createInstance(groupId, ctx)
const master = new GainNode(ctx, { gain: 0.5 })
pulse.audioNode.connect(master)
master.connect(ctx.destination)

// The module is told the transport: at its play, stop, jump and tempo, and as each bar begins
followWam(pulse.audioNode, transport)

transport.play()
/*
  transport.stop()                  silent, and the beat stays where it was
  transport.bpm = 140               the clicks go on from the beat, faster
  transport.signature = [3, 4]      (a bar of 3 beats: the high click is every third)
*/

/// wam-pulse.js

const moduleId = 'wada.example.pulse'
const { WamProcessor } = globalThis.webAudioModules.getModuleScope(moduleId)

class PulseProcessor extends WamProcessor {
  constructor(options) {
    super(options)
    this.transport = undefined
    // a click on its way: how many samples of it are made, at which pitch
    this.click = undefined
    this.lastBeat = undefined
  }
  // the transport, as it was told: the position is worked out from it, as the module counts no beats of its own. What was told
  // before goes on being the position, so that the beat that a bar begins with is not lost as the bar is told
  _onTransport(transport) {
    this.transport = transport
  }
  /** The beat of the transport, from 0, at a time of the context. */
  beatAt(time) {
    const { currentBar, currentBarStarted, tempo, timeSigNumerator } = this.transport
    return currentBar * timeSigNumerator + ((time - currentBarStarted) * tempo) / 60
  }
  _process(start, end, _inputs, outputs) {
    const out = outputs[0]
    const t = this.transport
    for (let i = start; i < end; i++) {
      let sample = 0
      if (t?.playing) {
        const beat = this.beatAt(currentTime + (i - start) / sampleRate)
        // a new beat starts a click: higher if it is the first of a bar. On the first sample after a start the beat that it is on is
        // new too, if it began a moment ago: the word that it plays comes a little after it did
        const fresh =
          this.lastBeat === undefined
            ? beat >= 0 && beat - Math.floor(beat) < 0.15
            : Math.floor(beat) !== Math.floor(this.lastBeat)
        if (fresh) {
          const high = Math.floor(beat) % t.timeSigNumerator === 0
          this.click = { age: 0, step: (high ? 1500 : 1000) / sampleRate }
        }
        this.lastBeat = beat
      } else {
        this.lastBeat = undefined
      }
      if (this.click) {
        const { age, step } = this.click
        sample = Math.sin(2 * Math.PI * step * age) * Math.exp(-age / (0.012 * sampleRate)) * 0.6
        this.click.age++
        if (age > 0.1 * sampleRate) this.click = undefined
      }
      for (const channel of out) channel[i] = sample
    }
    return true
  }
}

registerProcessor(moduleId, PulseProcessor)
