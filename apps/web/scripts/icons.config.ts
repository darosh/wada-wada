// The values that the node icons are made with, by type: what the node shows in the 3D view.
// A type with no entry in `overrides` gets its entry in `values`; an entry in `overrides` is
// laid over it, key by key, for a type whose icon does not look good with its defaults.

/** What a type shows by default: its values, as its kind in `apps/ui-3d/src/nodes` has them. */
export const values: Record<string, object> = {
  AnalyserNode: {
    mode: 'spectrum',
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    minDecibels: -100,
    maxDecibels: -30,
    wave: Array.from({ length: 128 }, (_, i) => Math.sin(i / 8) * 0.7),
    // a fall with peaks, as music has
    spectrum: Array.from({ length: 64 }, (_, i) => {
      const peak = (at: number, height: number) => height * Math.exp(-(((i - at) / 1.6) ** 2))
      return Math.min(1, 0.55 * Math.exp(-i / 18) + peak(6, 0.5) + peak(15, 0.35) + peak(27, 0.2))
    }),
  },
  AudioBufferSourceNode: {
    peaks: Array.from({ length: 64 }, (_, i) => 0.2 + 0.7 * Math.abs(Math.sin(i / 5))),
    length: '1 s',
    playbackRate: 1,
    detune: 0,
  },
  AudioDestinationNode: {
    sampleRate: 48000,
    baseLatency: 0.01,
    outputLatency: 0.02,
    channels: 2,
    maxChannels: 2,
  },
  MediaStreamAudioSourceNode: {
    sampleRate: 48000,
    baseLatency: 0.01,
    inputLatency: 0.02,
    channels: 2,
    device: '',
  },
  MediaElementAudioSourceNode: {
    state: 'playing',
    position: 42,
    duration: 184,
    playbackRate: 1,
    loop: false,
    name: 'sample.mp3',
  },
  MediaStreamAudioDestinationNode: { sampleRate: 48000, channels: 2, tracks: 1, live: true },
  Recorder: { open: [], recording: false },
  AudioWorkletNode: { gain: 0.5, rate: 2 },
  Wam: {},
  Jig: { gain: 0.5, rate: 2 },
  Instrument: {},
  Composite: {},
  ChannelMergerNode: { inputs: 6 },
  ChannelSplitterNode: { outputs: 6 },
  Clip: { state: 'playing', autostart: true, lit: true, bar: 1, beat: 1 },
  Transport: { state: 'playing', lit: true, bpm: 120, bar: 1, beatInBar: 1, beats: 4, unit: 4 },
  Pad: { pitch: 60 },
  MidiIn: { channel: 0, device: '' },
  MidiOut: { channel: 0, device: '' },
  MidiMonitor: {
    mode: 'roll',
    log: [
      [60, -5.5, -3],
      [64, -4.5, -1.5],
      [67, -3, -0.5],
      [72, -2, null],
    ],
  },
  Slider: { value: 0.5, min: 0, max: 1, step: 0.01 },
  Keyboard: { pitch: 60, range: 12 },
  ConstantSourceNode: { offset: 1 },
  ConvolverNode: { input: 2, buffer: 4 },
  IIRFilterNode: { feedforward: [0.1, 0.2, 0.1], feedback: [1, -0.5, 0.2], sampleRate: 48000 },
  DynamicsCompressorNode: { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 },
  StereoPannerNode: { pan: 0.75 },
  PannerNode: { positionX: 1, positionY: 0, positionZ: 0, refDistance: 1, rolloffFactor: 1 },
  DelayNode: { delayTime: 0.25 },
  WaveShaperNode: {
    curve: Array.from({ length: 65 }, (_, i) => Math.tanh((i / 32 - 1) * 3)),
    oversample: 'none',
  },
  BiquadFilterNode: { type: 'lowpass', frequency: 1000, Q: 1, gain: 0, detune: 0 },
  GainNode: { gain: 0.7 },
  OscillatorNode: { type: 'sine', frequency: 440, detune: 0 },
}

/** Laid over `values` of a type, key by key: for an icon that does not look good by default. */
export const overrides: Record<string, object> = {}

/**
 * Where a type that is not of the browser is told about, from the root of the repository:
 * a file and a heading of it, the closest there is. A type of the browser is linked to MDN.
 */
export const links: Record<string, string> = {
  Clip: 'packages/runtime/README.md#clip',
  Recorder: 'packages/runtime/README.md#recordercontext-from-options',
  Transport: 'packages/runtime/README.md#createtransportctx-options-transport',
  Pad: 'README.md#notes-and-midi',
  Keyboard: 'README.md#notes-and-midi',
  MidiIn: 'README.md#notes-and-midi',
  MidiOut: 'README.md#notes-and-midi',
  MidiMonitor: 'README.md#notes-and-midi',
  Instrument: 'FILE_FORMAT.md#instruments',
  Slider: 'FILE_FORMAT.md#variable-sliders',
  Tip: 'FILE_FORMAT.md#inline-tips',
  Info: 'FILE_FORMAT.md#info-nodes',
  Composite: 'FILE_FORMAT.md#composites',
  Jig: 'JIG.md#the-node',
  Wam: 'WAM.md#wada-wada-specific',
}
