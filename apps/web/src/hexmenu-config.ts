// The honeycomb menu of the 3D view: where its cells are, how big, and what they say.
// Everything to try out is here. Cells are axial `[q, r]` with the corners up and down,
// `[1, 0]` is to the right, `[0, 1]` down and to the right, `[-1, 1]` down and to the left.

export type Cell = readonly [q: number, r: number]

/**
 * One cell of a menu. With `type` it adds a node of that type. With `items` it is a folder: it opens
 * a submenu of them, and the options of how it does that are of the folder itself. Both are the same
 * object, and so are the items of the root menu (`HEX_MENU.items`) and of a folder: to leave one out,
 * comment it out.
 */
export interface HexItem {
  /** What the cell says. Without it: the abbreviation of the type. */
  label?: string
  /**
   * Where the cell is, around the middle of its menu. Without it the cell takes a free one of the
   * spiral, after those that are placed.
   */
  cell?: Cell
  /** The node type to add. A cell with a type is a circle, a folder or one without is a hexagon. */
  type?: string
  /** It is there, and cannot be chosen, or opened. */
  disabled?: boolean
  /** The cells of the submenu that this one opens. */
  items?: HexItem[]

  /* what only a folder has, and what is not said here is from `HEX_MENU.folder` */

  /** The size of the cells of its submenu, compared to the root menu. */
  scale?: number
  /** Its cells sit on a side, a corner to each side, and not on a tip. */
  side?: boolean
  /**
   * The shape behind its cells is one circle that fits them, a margin wider, and not the cells
   * and what joins them.
   */
  radial?: boolean
  /**
   * How far the middle of its submenu is moved from this cell, away from the middle of the menu
   * that has this cell: in steps between cells of the root menu. 0 puts it on this cell.
   */
  push?: number
  /** Instead of `push`: the middle of its submenu, as a cell of the root menu, from its middle. */
  anchor?: Cell
  /** How far the shape behind the cells of its submenu reaches beyond them, in pixels. */
  margin?: number
  /** The spiral that places the cells without a `cell` starts with the middle: `true`, or the first ring. */
  spiralFromCenter?: boolean
}

export const HEX_MENU = {
  /** From the middle to a corner of a cell of the first level, in pixels. */
  size: 36 + 8,
  /**
   * The cells of the first level sit on a side, not on a tip. The cells then run differently:
   * `[0, -1]` is straight up and `[0, 1]` straight down, `[1, 0]` is down and to the right.
   */
  side: true as boolean | undefined,
  /** The shape behind the cells of the root menu is a circle that fits them: see `radial` of an item. */
  radial: true as boolean | undefined,
  /** The space between cells, in pixels. */
  gap: 16,
  /**
   * The shape behind the cells of the root menu, and of a submenu (`margin` of its folder): one for
   * all cells of a menu, as far from them as the margin says, in pixels.
   */
  background: {
    margin: 8,
    /** The rounding of its corners, at the most the margin. */
    round: 8,
    /** The width of its outline. */
    line: 1,
  },
  /** The cells of the root menu, around the middle one. */
  items: [
    { label: '', cell: [0, 0], disabled: true },
    {
      label: 'SRC',
      cell: [+1, -1],
      side: true,
      items: [
        { type: 'OscillatorNode', cell: [0, 0] },
        { type: 'ConstantSourceNode', cell: [1, -1] },
        { type: 'CompositeSource', cell: [2, -2] },
        { type: 'AudioBufferSourceNode', cell: [2, 0] },
        { type: 'MediaStreamAudioSourceNode', cell: [1, 0] },
        { type: 'MediaElementAudioSourceNode', cell: [2, -1] },
      ],
    },
    {
      label: 'FX',
      cell: [1, 0],
      items: [
        { type: 'GainNode', cell: [0, 0] },
        { type: 'BiquadFilterNode', cell: [1, 0] },
        { type: 'IIRFilterNode', cell: [2, 0] },
        { type: 'CompositeFX', cell: [3, 0] },

        { type: 'StereoPannerNode', cell: [1, -1] },
        { type: 'PannerNode', cell: [2, -1] },
        { type: 'DynamicsCompressorNode', cell: [3, -1] },

        { type: 'DelayNode', cell: [0, 1] },
        { type: 'ConvolverNode', cell: [1, 1] },
        { type: 'WaveShaperNode', cell: [2, 1] },

        { type: 'AudioWorkletNode', cell: [4, -1] },
        { type: 'Jig', cell: [3, 1] },
        { type: 'Wam', cell: [4, 0] },
      ],
    },
    {
      label: 'INSTR',
      cell: [-1, 0],
      items: [
        { type: 'Keyboard', cell: [0, 0] },
        { type: 'Pad', cell: [-1, 0] },
        { type: 'Instrument', cell: [-3, 0] },
        { type: 'Clip', cell: [0, -1] },
        { type: 'Transport', cell: [-2, -1] },
        { type: 'MidiIn', cell: [-1, 1] },
        { type: 'MidiOut', cell: [-2, 1] },
        { type: 'MidiMonitor', cell: [-1, -1] },
        { type: 'Slider', cell: [-2, 0] },
      ],
    },
    {
      label: 'ROUTE',
      cell: [-1, 1],
      side: true,
      items: [
        { type: 'ChannelSplitterNode', cell: [-0, 0] },
        { type: 'ChannelMergerNode', cell: [-1, 1] },
        { type: 'MediaStreamAudioDestinationNode', cell: [0, 1] },
      ],
    },
    { type: 'Tip', cell: [0, -1] },
    { type: 'AnalyserNode', cell: [0, 1] },
  ] as HexItem[],
  /** What the folders have in common: a folder changes it with its own options. */
  folder: {
    scale: 1,
    push: 0.87,
    margin: 8,
    spiralFromCenter: true,
    side: undefined,
    radial: undefined,
  } as Required<Pick<HexItem, 'scale' | 'push' | 'margin' | 'spiralFromCenter'>> &
    Pick<HexItem, 'side' | 'radial'>,
  /** The abbreviations of the types. A type that is not here gets its first letters. */
  abbreviations: {
    OscillatorNode: 'OSC',
    ConstantSourceNode: 'CONST',
    AudioBufferSourceNode: 'BUF',
    MediaElementAudioSourceNode: 'ELEM',
    MediaStreamAudioSourceNode: 'MIC',
    MediaStreamAudioDestinationNode: 'SOUT',
    AudioWorkletNode: 'WORK',
    Jig: 'JIG',
    Wam: 'WAM',
    CompositeSource: 'COMPO',
    BiquadFilterNode: 'FITL',
    ConvolverNode: 'CONV',
    DelayNode: 'DLY',
    DynamicsCompressorNode: 'COMPR',
    GainNode: 'GAIN',
    IIRFilterNode: 'IIR',
    PannerNode: 'PAN3',
    StereoPannerNode: 'PAN',
    WaveShaperNode: 'SHAPE',
    CompositeFX: 'COMPO',
    Instrument: 'INST',
    Clip: 'CLIP',
    Keyboard: 'KEYS',
    Pad: 'PAD',
    MidiIn: 'MIN',
    MidiOut: 'MOUT',
    MidiMonitor: 'MON',
    Slider: 'SLIDE',
    ChannelSplitterNode: 'SPLIT',
    ChannelMergerNode: 'MERGE',
  } as Record<string, string>,
  /** What a type that is not in `abbreviations` is called: this many letters. */
  fallbackLetters: 4,
  /** A menu at the edge of the screen is cut off, and shows more as the pointer goes there. */
  reveal: {
    /** The pointer goes this far toward an edge, at the most, to have all that is beyond it, in pixels. */
    travel: 512,
    /** What is kept of room beyond the cells of the first level, for the submenus, in pixels. */
    margin: 2,
  },
  /** How the cells look: the colours are those of the other menus, `--menu-bg` and the rest of app.css. */
  look: { dimmed: 0.33, fontSize: 0.3 },
}

/** The label of a type. */
export const abbreviate = (type: string) =>
  HEX_MENU.abbreviations[type] ??
  type.replace(/Node$/, '').slice(0, HEX_MENU.fallbackLetters).toUpperCase()
