// The types of node that show more than their name.
import { analyser } from './analyser.ts'
import { buffer } from './buffer.ts'
import { merger, splitter } from './channels.ts'
import { clip } from './clip.ts'
import { compressor } from './compressor.ts'
import { constant } from './constant.ts'
import { delay } from './delay.ts'
import { filter } from './filter.ts'
import { gain } from './gain.ts'
import type { NodeKind } from './kind.ts'
import { keyboard } from './keyboard.ts'
import { oscillator } from './oscillator.ts'
import { output } from './output.ts'
import { pad } from './pad.ts'
import { pan } from './pan.ts'
import { shaper } from './shaper.ts'
import { tip } from './tip.ts'
import { worklet } from './worklet.ts'

export const kinds: Record<string, NodeKind> = {
  AnalyserNode: analyser,
  AudioBufferSourceNode: buffer,
  AudioDestinationNode: output,
  AudioWorkletNode: worklet,
  ChannelMergerNode: merger,
  ChannelSplitterNode: splitter,
  Clip: clip,
  Pad: pad,
  Tip: tip,
  Keyboard: keyboard,
  ConstantSourceNode: constant,
  DynamicsCompressorNode: compressor,
  StereoPannerNode: pan,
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
