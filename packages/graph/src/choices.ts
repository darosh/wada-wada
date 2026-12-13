// The values of properties that take one of a few strings. The browser can't be
// asked for them.
const FILTERS = [
  'lowpass',
  'highpass',
  'bandpass',
  'lowshelf',
  'highshelf',
  'peaking',
  'notch',
  'allpass',
]

const choices: Record<string, string[]> = {
  // not "custom": that is set with `setPeriodicWave`, assigning it throws
  'OscillatorNode.type': ['sine', 'square', 'sawtooth', 'triangle'],
  'BiquadFilterNode.type': FILTERS,
  oversample: ['none', '2x', '4x'],
  panningModel: ['equalpower', 'HRTF'],
  distanceModel: ['linear', 'inverse', 'exponential'],
  channelCountMode: ['max', 'clamped-max', 'explicit'],
  channelInterpretation: ['speakers', 'discrete'],
}

export const choicesOf = (nodeType: string, prop: string): string[] | undefined =>
  choices[`${nodeType}.${prop}`] ?? choices[prop]
