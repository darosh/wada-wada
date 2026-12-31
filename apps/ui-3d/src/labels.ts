// The short name on a node.

const labels: Record<string, string> = {
  OscillatorNode: 'OSC',
  GainNode: 'GAIN',
  BiquadFilterNode: 'FILT',
  IIRFilterNode: 'IIR',
  AudioDestinationNode: 'OUT',
  DelayNode: 'DLY',
  AudioBufferSourceNode: 'BUF',
  ConstantSourceNode: 'CONST',
  WaveShaperNode: 'SHAPE',
  DynamicsCompressorNode: 'COMP',
  ConvolverNode: 'CONV',
  StereoPannerNode: 'PAN',
  PannerNode: 'SPAT',
  AnalyserNode: 'ANLY',
  ChannelSplitterNode: 'SPLIT',
  ChannelMergerNode: 'MERGE',
  AudioWorkletNode: 'WRKLT',
  ScriptProcessorNode: 'SCRPT',
  MediaElementAudioSourceNode: 'ELEM',
  MediaStreamAudioSourceNode: 'STIN',
  MediaStreamAudioDestinationNode: 'STOUT',
  Recorder: 'REC',
  Instrument: 'INST',
  Clip: 'CLIP',
  Transport: 'TRNS',
  Keyboard: 'KEYS',
  Pad: 'PAD',
  MidiIn: 'MIN',
  MidiOut: 'MOUT',
  MidiMonitor: 'MMON',
  Tip: 'TIP',
  Slider: 'SLIDE',
}

/** 2 to 5 capital letters. */
export const labelOf = (type: string) =>
  labels[type] ??
  type
    .replace(/Node$/, '')
    .replace(/[^a-z]/gi, '')
    .toUpperCase()
    .slice(0, 5)
    .padEnd(2, 'X')

/** The type as words: without the leading Audio and the trailing Node, split where a capital starts. */
export const typeName = (type: string) =>
  type
    .replace(/^Audio(?=[A-Z])/, '')
    .replace(/Node$/, '')
    .replace(/(.)Filter$/, '$1 Filter')
    .replaceAll(/(?<=[a-z\d])(?=[A-Z])/g, ' ')
