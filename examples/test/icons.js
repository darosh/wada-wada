/*
  A sheet of the signs that nodes carry, each in its variations, to look at in the 3D view
  (in the menu as `test/icons` in development). Nothing is connected to the speakers: the
  connections are only there to give a node its input, and no sound plays.
  Not covered, because it needs a second file: the gear of an AudioWorkletNode.
*/
import { Clock, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'

const ctx = new AudioContext()
const clock = new Clock(ctx, { cps: 0.4 })

// the output: a circle open to the right, with an arrow
const out = ctx.destination

// a buffer source: the waveform of what it plays
const wave = new AudioBuffer({ length: 4800, sampleRate: ctx.sampleRate })
const samples = wave.getChannelData(0)
for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 40) * (1 - i / samples.length)
const bufferSource = new AudioBufferSourceNode(ctx, { buffer: wave })
bufferSource.connect(out)

// an instrument (an arrow into a call), and a clip (a triangle) that plays it
/** @instrument */
const playBlip = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 440 })
  osc.start(time)
  osc.stop(time + 0.1)
}
play('[blip*2]', { blip: playBlip }, { clock })

// a split, and a merge: one line for each channel, from 1 to the most there are
const splitOutputs = [1, 2, 3, 6, 16, 32]
const splitters = splitOutputs.map((numberOfOutputs) => new ChannelSplitterNode(ctx, { numberOfOutputs }))
const mergers = splitOutputs.map((numberOfInputs) => new ChannelMergerNode(ctx, { numberOfInputs }))

// a composite: a circle with a smaller one for each node inside it, up to 12
const inside = (count) =>
  class extends GainNode {
    constructor(context) {
      super(context)
      for (let i = 0; i < count; i++) new GainNode(context)
    }
  }
class Hub0 extends inside(0) {}
class Hub1 extends inside(1) {}
class Hub3 extends inside(3) {}
class Hub6 extends inside(6) {}
class Hub12 extends inside(12) {}
class Hub13 extends inside(13) {}
const hubs = [Hub0, Hub1, Hub3, Hub6, Hub12, Hub13].map((Hub) => new Hub(ctx))

// a convolver, in the six cases of the spec. What comes in is a mono oscillator or a stereo
// buffer source, the response has 1, 2 or 4 channels, and the sign follows both live.
const mono = new OscillatorNode(ctx)
const stereo = new AudioBufferSourceNode(ctx, { buffer: new AudioBuffer({ numberOfChannels: 2, length: 128, sampleRate: ctx.sampleRate }) })
const response = (numberOfChannels) => new AudioBuffer({ numberOfChannels, length: 128, sampleRate: ctx.sampleRate })

// mono in, mono response
const monoMono = new ConvolverNode(ctx, { buffer: response(1) })
mono.connect(monoMono)
// mono in, stereo response
const monoStereo = new ConvolverNode(ctx, { buffer: response(2) })
mono.connect(monoStereo)
// stereo in, mono response: the second channel has no pill
const stereoMono = new ConvolverNode(ctx, { buffer: response(1) })
stereo.connect(stereoMono)
// stereo in, stereo response
const stereoStereo = new ConvolverNode(ctx, { buffer: response(2) })
stereo.connect(stereoStereo)
// stereo in, a "true stereo" matrix of 4
const stereoMatrix = new ConvolverNode(ctx, { buffer: response(4) })
stereo.connect(stereoMatrix)
// mono in, a matrix of 4
const monoMatrix = new ConvolverNode(ctx, { buffer: response(4) })
mono.connect(monoMatrix)
// no response yet: dim
const noResponse = new ConvolverNode(ctx)
mono.connect(noResponse)
