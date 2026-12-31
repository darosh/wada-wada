// Which kind of node a type is. The add menu and the colours of a theme both go by it.

/** `misc` is where every type that is not listed goes. */
export type CategoryName = 'source' | 'effect' | 'instrument' | 'destination' | 'misc'

/** In the order of the add menu. The destination cannot be added. */
export const categoryNames: readonly CategoryName[] = [
  'source',
  'effect',
  'misc',
  'instrument',
  'destination',
]

const listed: Record<Exclude<CategoryName, 'misc'>, readonly string[]> = {
  source: [
    'OscillatorNode',
    'ConstantSourceNode',
    'AudioBufferSourceNode',
    'MediaElementAudioSourceNode',
    'MediaStreamAudioSourceNode',
    'CompositeSource',
  ],
  effect: [
    'BiquadFilterNode',
    'ConvolverNode',
    'DelayNode',
    'DynamicsCompressorNode',
    'GainNode',
    'IIRFilterNode',
    'PannerNode',
    'StereoPannerNode',
    'WaveShaperNode',
    'CompositeFX',
  ],
  instrument: [
    'Instrument',
    'Clip',
    'Transport',
    'Keyboard',
    'Pad',
    'MidiIn',
    'MidiOut',
    'MidiMonitor',
    'Slider',
  ],
  destination: ['AudioDestinationNode', 'MediaStreamAudioDestinationNode', 'Recorder'],
}

const byType = new Map<string, CategoryName>(
  Object.entries(listed).flatMap(([name, types]) =>
    types.map((type) => [type, name as CategoryName] as const),
  ),
)

/** The category of a type: `misc` for one that no category lists. */
export const categoryOf = (type: string): CategoryName => byType.get(type) ?? 'misc'
