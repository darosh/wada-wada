// The types of node that show more than their name.
import { eventTypes } from '@wada-wada/graph'
import { analyser } from './analyser.ts'
import { buffer } from './buffer.ts'
import { merger, splitter } from './channels.ts'
import { clip } from './clip.ts'
import { composite } from './composite.ts'
import { compressor } from './compressor.ts'
import { constant } from './constant.ts'
import { convolver } from './convolver.ts'
import { delay } from './delay.ts'
import { element } from './element.ts'
import { filter } from './filter.ts'
import { gain } from './gain.ts'
import { iir } from './iir.ts'
import { input } from './input.ts'
import type { NodeKind } from './kind.ts'
import { keyboard } from './keyboard.ts'
import { oscillator } from './oscillator.ts'
import { output } from './output.ts'
import { pad } from './pad.ts'
import { pan } from './pan.ts'
import { midi, midiOut } from './midi.ts'
import { monitor } from './monitor.ts'
import { panner } from './panner.ts'
import { shaper } from './shaper.ts'
import { slider } from './slider.ts'
import { recorder } from './recorder.ts'
import { streamOut } from './stream-out.ts'
import { tip } from './tip.ts'
import { transport } from './transport.ts'
import { jig, wam } from './wam.ts'
import { worklet } from './worklet.ts'

export const kinds: Record<string, NodeKind> = {
  AnalyserNode: analyser,
  AudioBufferSourceNode: buffer,
  AudioDestinationNode: output,
  AudioWorkletNode: worklet,
  MediaStreamAudioSourceNode: input,
  MediaElementAudioSourceNode: element,
  MediaStreamAudioDestinationNode: streamOut,
  Recorder: recorder,
  ChannelMergerNode: merger,
  ChannelSplitterNode: splitter,
  Clip: clip,
  Transport: transport,
  Pad: pad,
  MidiIn: midi,
  MidiOut: midiOut,
  MidiMonitor: monitor,
  Tip: tip,
  // the same look: an info says what a tagged `console.info` said, and a tip what its text says
  Info: tip,
  Slider: slider,
  Keyboard: keyboard,
  ConstantSourceNode: constant,
  ConvolverNode: convolver,
  IIRFilterNode: iir,
  DynamicsCompressorNode: compressor,
  StereoPannerNode: pan,
  PannerNode: panner,
  DelayNode: delay,
  WaveShaperNode: shaper,
  BiquadFilterNode: filter,
  GainNode: gain,
  OscillatorNode: oscillator,
}

/** What of each such type can be edited in the view: numbers and strings of the code. */
export const editable: Record<
  string,
  { params: readonly string[]; props: readonly string[]; named?: boolean }
> = Object.fromEntries(
  Object.entries(kinds).map(([type, { params, props, named }]) => [type, { params, props, named }]),
)

/**
 * A class of the code that extends a node, such as `class Tremolo extends GainNode`: it is not
 * a type of the browser, and it is not one of ours. It shows as a worklet does, by the
 * parameters that it has when it runs.
 */
const isCustom = (type: string) =>
  !(type in kinds) && !(type in globalThis) && !(eventTypes as readonly string[]).includes(type)

/** What the graph knows of a node that is not told by its type: its classes, and what it made. */
export interface NodeFacts {
  bases?: readonly string[]
  members?: readonly string[]
  wam?: boolean
}

/**
 * A class of the code that extends a worklet and made no nodes of its own is a worklet, such as
 * the node of a Web Audio Module. Another is a composite, a hub of what it is made of.
 */
const isWorklet = (facts?: NodeFacts) =>
  !facts?.members?.length && !!facts?.bases?.includes('AudioWorkletNode')

/** How a type of node is shown, and for a class of the code, by what it extends. */
export const kindOf = (type: string, facts?: NodeFacts): NodeKind | undefined => {
  if (kinds[type]) return kinds[type]
  if (!isCustom(type)) return undefined
  // a module is a sun, also when it is made of nodes of its own
  if (type === 'JigNode') return jig
  if (facts?.wam || facts?.bases?.includes('WamNode')) return wam
  if (facts?.members?.length) return composite
  return isWorklet(facts) ? worklet : composite
}

/** What of a type can be edited in the view. */
export const editableOf = (type: string) =>
  editable[type] ?? (isCustom(type) ? editable.AudioWorkletNode : undefined)
