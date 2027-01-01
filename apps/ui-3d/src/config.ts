// The sizes, margins and segment counts of the view. Colours are in `theme.ts`.
//
// Read each as `GROUP.key`, never destructured: `tests/config.test.ts` looks for that,
// and so finds what is no longer used.
import type { EaseName } from './ease.ts'

/** The body of a node, in world units. */
export const NODE = {
  radius: 0.42,
  /** How thick it is, and how much of that and of its edge is bevelled. */
  depth: 0.12,
  bevel: 0.028,
  /** Between the front of a body and what is on it, and from one shape of that to the next. */
  above: 0.006,
  layer: 0.0015,
}

/** What marks a node that is muted, silenced by a solo, or soloed. */
export const MIX = {
  /** How much of the picture the veil takes away. */
  veil: 0.6,
  /** The layers of the veil and of the X, over all of a picture. */
  layer: 8,
  /** From the middle of a muted node to the ends of its X, in world units: inside the rim. */
  radius: NODE.radius - NODE.bevel * 1.5,
  /** The width of the lines of the X, in discs, as those of the signs of nodes. */
  stroke: NODE.bevel * 2,
  /** Dashes of the rim of a soloed node that pass in a second. */
  speed: 0.9 * 1.5,
}

export const SEGMENTS = {
  /** Around a body, and the same drawn as lines: fewer, so that they can be told apart. */
  body: 48,
  bodyWire: 24,
  ballWire: 16,
  ballWireRows: 10,
  /** Points of the curve of a filter, and corners of a dot on a picture. */
  curve: 96,
  /**
   * Of those, how many start evenly spread, how many are added at once, how far in dB a piece
   * may be from the curve before it is split, and the least between two.
   */
  curveStart: 16,
  curveTolerance: 0.08,
  curveBatch: 8,
  curveFinest: 1e-5,
  /** Pieces of the curve of a compressor. */
  compressor: 48,
  /** Points of a wave. */
  wave: 128,
  marker: 12,
  /** Degrees of an arc from one point of it to the next. */
  arc: 3,
  /** Along a plain link. */
  link: 32,
}

/** The ribbon of a link, in world units. */
export const LINK = {
  width: 0.05,
  /**
   * How a link glows as a whole. `dim` is how bright it is without a signal and `bright` what a
   * full signal adds. `own` is how much of its colour it has by itself, the rest comes with the
   * signal. `hover` is the least that a link under the pointer glows.
   */
  glow: { dim: 0.15, bright: 1.2, own: 0.4, hover: 0.5 },
  /** The same while the Flow FX is on: the dots show the signal, so the line itself glows less. */
  glowFlow: { dim: 0.15, bright: 0.25, own: 0.4, hover: 0.5 },
  /**
   * The signal dots along a link, in world units: the gap between two, how fast they run, the
   * tail of a faint and of a full signal, the size of the head, how much light they add, and how
   * fast they appear with the signal (the level times this is how much of them is seen).
   */
  flow: {
    period: 1.2,
    speed: 0.8,
    tail: { least: 0.05, most: 0.8 },
    head: 0.05,
    gain: 4,
    appear: 10,
    /**
     * Whether the gaps of a dashed link have a length on the map of the flow: the dots run across
     * them and the dashes are windows on one flow. If not, a dash goes on where the one before ended.
     */
    gapsMapped: false,
    /** A dashed link, of modulation or events, shows only pieces of a trail: it is made longer and brighter by these. */
    dashed: { tail: 2, reach: 2 },
  },
  /** A dash of modulation, the gap after it, and the points along it. */
  dash: 0.16,
  dashGap: 0.1,
  dashPoints: 4,
  /** Between two dots of events, each as long as it is wide. */
  dotGap: 0.08,
  /**
   * How opaque a link is without a signal, while the patch plays and while it is stopped: a
   * silent link of a playing patch does not cover the glow of a node. A signal fills it up to 1.
   */
  idle: { play: 0.3, stop: 1 },
  /**
   * The depth bias of a link, which tells which one of links that run on each other is in front
   * (WebGL only): a link has one of `steps` biases by its id, each `unit` more than the one
   * before. Too much of it pulls a link through the port that it ends in.
   */
  bias: { steps: 16, unit: 10 },
}

/** The outline of a selected node, or of one under the pointer: as big as its ball. */
export const RING = {
  /** From one dash to the next, in world units, and how much of that is drawn. */
  period: 0.2,
  fill: 0.55,
  /** Pieces of one dash. */
  points: 3,
  /** Dashes that pass in a second around a selected node. */
  speed: -0.9,
}

/** Connection points. */
export const PORT = {
  /** How deep they are: more than the thickest cable. */
  depth: 0.11,
  /** The radius of an output, of an input, and of the hole of an input as a part of it. */
  column: 0.065,
  ring: 0.085,
  hole: 0.45,
  /** From the middle of an input to where its cable ends, in the wall around the hole. */
  entry: 0.065,
  /** The triangle of an input of a parameter: from its base to its tip, and its base. */
  arrowLong: 0.12,
  arrowWide: 0.15,
  /** How far into the rim of its node each reaches, so that no gap shows. */
  sink: 0.006,
  /** Corners of the round ones. */
  sides: 20,
  /** Between two of a node, in radians. */
  apart: 0.35,
}

export const BALL = {
  /** The size of the ball of a node. */
  radius: 0.65,
  /** A routed link stays this far from the middle of every node. */
  clear: 0.72,
}

/** The way of a link around nodes. */
export const ROUTE = {
  /** A link comes no closer than this to the middle of a node that it leaves. */
  dip: 0.46,
  /** The radius of the bend that takes it into a port. */
  bend: 0.16,
  /** A port turned further than this from the other end means a way round its node. */
  away: (75 * Math.PI) / 180,
  /** The most that it turns between two of its points, in radians. */
  step: Math.PI / 30,
  /** The most between two points of a straight piece. */
  spacing: 0.08,
}

/** The honeycomb. */
export const GRID = {
  /** From the centre of a cell to its corners. */
  cell: 1,
  /** Cells drawn around the nodes. */
  around: 1,
  /** Behind the nodes and cables. */
  depth: -0.02,
  /** Of a cell, for the one that a node will drop into. */
  marker: 0.96,
}

/** The dashed outline around the cells of nodes that were made in the same function. */
export const GROUP = {
  /** How far inside the sides of the cells it runs: 0 on them, 1 on the ring of a selected node. */
  margin: 0.5,
  /** The radius of its corners, in cells. */
  round: 0.3,
  /** Gaps along one side of a cell. A dash is on every corner, so that the dashes join up. */
  gaps: 4,
  /** How much of one gap and dash together the dash is. */
  fill: 0.55,
  /** Pieces of one dash, so that it can follow a corner. */
  points: 4,
}

export const LAYOUT = {
  /** Width over height that packed groups aim for. Not the window's, so layouts repeat. */
  aspect: 16 / 10,
}

/** The shots of the autopilot, which films the patch by itself (key a). */
export const AUTOPILOT = {
  /** The same seed and the same live values give the same shots. */
  seed: 1,
  /**
   * What each kind of shot may be. The weight is how often it is chosen. The hold is how long
   * it lasts, in ms, from when the camera sets out: the next shot starts as soon as that is over and the camera is nearly there, while it is still slowing down. The reach is a fraction of the reach that shows everything (for a cluster
   * a multiple of the reach that fits its nodes). Tilt and yaw are degrees (yaw is a turn off the
   * way the camera looked from).
   */
  moves: {
    detail: { weight: 3, hold: [3500, 6500], reach: [0.08, 0.22], tilt: [0, 55], yaw: [-25, 25] },
    generator: {
      weight: 2.5,
      hold: [4000, 7000],
      reach: [0.12, 0.3],
      tilt: [20, 60],
      yaw: [-30, 30],
    },
    cluster: { weight: 2.5, hold: [4500, 8000], reach: [1.05, 1.3], tilt: [0, 35], yaw: [-20, 20] },
    flyover: {
      weight: 1.5,
      hold: [7000, 11000],
      reach: [0.12, 0.3],
      tilt: [60, 78],
      yaw: [-40, 40],
    },
    overview: { weight: 1, hold: [3500, 6000], reach: [1, 1.1], tilt: [0, 45], yaw: [-15, 15] },
  } satisfies Record<
    'detail' | 'generator' | 'cluster' | 'flyover' | 'overview',
    {
      weight: number
      hold: [number, number]
      reach: [number, number]
      tilt: [number, number]
      yaw: [number, number]
    }
  >,
  /** The weights of the kinds while nothing sounds: calm. */
  silent: { detail: 1, generator: 0, cluster: 0, flyover: 2, overview: 5 },
  /** Below this level (0 to 1) of every node nothing sounds. */
  quiet: 0.05,
  /** What a kind that was just shot is multiplied by. */
  again: 0.2,
  /** How much each kind of detail is wanted: a node at its loudest, lowest or highest value, or moved most. */
  info: { peak: 3, low: 1.5, high: 1.5, change: 2.5 },
  /** The stiffness of the springs, per second: the larger the quicker. */
  omega: { move: 0.9, reach: 0.9, tilt: 1, yaw: 0.9, centre: 2.5 },
  /**
   * What each spring follows is itself a spring that goes to the shot, this much stiffer (times
   * `omega`), so that a move starts by speeding up slowly, and not at once.
   */
  follow: 1.6,
  /**
   * A move to a shot (`move.ts`) takes as long as its distance needs, and at least `shortest` ms, and
   * for a shot that is held, as long as that takes (so the camera is never still between shots). The
   * next shot begins when the move is `switch` of the way, with the speed and push that the camera has.
   */
  move: {
    shortest: 1500,
    switch: 0.75,
    /**
     * The fastest moment of a move: the position, in reaches a second; the zoom, in the logarithm of
     * the size a second (0.05 is 5 % of the size); the tilt and the turn, in degrees a second.
     */
    pace: { where: 0.042 * 1.5, zoom: 0.05 * 1.25, turn: 2.3 * 1.25 },
  },
  /**
   * The camera never comes so close that fewer cells than this fit the height of the screen,
   * on the occupied floor that is nearest to it.
   */
  minCells: 2.5,
  /** The autopilot goes on this long, in ms, after the last input of the user. */
  resume: 4000,
  /** What a constant source is wanted for a shot, as a part of other nodes: it is dull to look at. */
  constant: 0.1,
  /** A node that the autopilot selected stays selected at least this long, in ms. */
  selectHold: 3000,
  /** The node that is selected first, on the start, stays selected this long, in ms. */
  firstHold: 7000,
  /** A node of the same type as the one selected before counts as this many times farther, so it is chosen less. */
  sameType: 4,
  /** How long the way back takes to settle, in ms. */
  back: 1800,
  /** A node that has no inputs and sounds is a generator, from this level. */
  loud: 0.15,
}

export const CAMERA = {
  /** While recording, the hand at the camera (pan, wheel, tilt) is followed by a gimbal: about this many ms for the camera to come to where it asked. 0 is no gimbal. */
  gimbal: 350,
  /** While recording, a look at a far node (Tab) settles in this many seconds for each reach of distance, so that it is not a fast flight, and at most `lookMax` ms. */
  lookPace: 1.6,
  lookMax: 2400,
  /** The flight of a double click back to the first sight, in ms: by hand, and while the camera is recorded. */
  home: { ms: 700, recorded: 1400 },
  /** The field of view, in degrees, when tilted. */
  fov: 24,
  /** From straight above it is this narrow, as good as orthographic, and it widens to `fov` over the first `fovUntil` degrees of tilt. */
  topFov: 1,
  /**
   * The tilt, in degrees, from which the lens is the full `fov`. Less of it is more perspective for the tilts that the autopilot
   * flies at (most of its shots are tilted less than 60), but the camera goes back and forth further for the same tilt:
   * the dolly keeps what is at the target as big, so it is ~24 times further away from above than at `fov`.
   */
  fovUntil: 12,
  /** How the lens goes from `topFov` to `fov` over that: one that is level at the ends has no corner at the full lens, and holds the flat one a little from above, where the dolly goes back fastest. */
  fovCurve: 'inOutCubic' as EaseName,
  minDistance: 2,
  /** The closest that a graph is framed from, and the world units around it. */
  minFrame: 8,
  margin: 1.5,
  /** How far a camera goes back, as a number of the framed distance. */
  farthest: 4,
  /**
   * The zoom of the wheel is that of `OrbitCamera` at its defaults, which is applied at once, with no
   * damping or inertia: each event takes `base` to the power of its delta times `perUnit`. A pinch
   * (a wheel with Ctrl) comes in tiny deltas, so it counts `pinch` times, a line `line` pixels, a page `page`.
   * One event changes the distance by `limit` times at the most, so that a quick pinch does not cross all of it.
   */
  zoom: { base: 0.95, perUnit: 0.01, pinch: 10, line: 16, page: 100, limit: 2 },
  /** A wheel with Shift changes the floor for each of this much. */
  notch: 100,
}

/** How long each movement of the camera and of the nodes takes, in ms, and its easing curve (`ease.ts`). */
export const MOTION: Record<
  'tilt' | 'turn' | 'pan' | 'zoom' | 'floor' | 'billboard',
  { ms: number; ease: EaseName }
> = {
  /** The camera turns to another tilt. */
  tilt: { ms: 440, ease: 'smootherStep' },
  /** The arrows turn the camera about what it looks at. */
  turn: { ms: 280, ease: 'smoothStep' },
  /** Mod and the arrows pan the camera, and a look at a point moves it. */
  pan: { ms: 140, ease: 'cameraGlide' },
  /** The arrows bring the camera closer or further. */
  zoom: { ms: 140, ease: 'cameraGlide' },
  /** The camera goes to another floor. */
  floor: { ms: 480, ease: 'smootherStep' },
  /** A selected node turns to the camera, and back to its floor. */
  billboard: { ms: 280, ease: 'cameraGlide' },
}

/** Turning the camera about what it looks at, and coming closer, with the arrows and with Shift and the drag. */
export const ORBIT = {
  /** Degrees of yaw for a press of an arrow. */
  step: 15,
  /** How much closer an arrow brings the camera, as a share of the distance (further is the other way). */
  dolly: 1.25,
  /** How far Mod and an arrow pans the camera, as a share of the height that it sees. */
  pan: 0.14,
  /** Degrees of yaw and of tilt for a pixel of a drag with Shift. */
  perPixel: 0.3,
}

/** Levels of the honeycomb, one above the other. */
export const FLOORS = {
  /** From one floor to the next, in world units. */
  gap: 3,
}

/** How the camera tilts, in degrees: 0 looks straight down at the floor, 90 along it. */
export const TILT = {
  /** The tilts that can be chosen, from the lowest. */
  steps: [0, 30, 60, 70, 75, 80, 85, 90],
  /** A camera that looked exactly along the floor would not know which way is up. */
  limit: 89.5,
}

/** The panel at the side of the screen: tilt on its upper half, floors on its lower. */
export const PANEL = {
  /** Pixels. */
  width: 36,
  /** How much wider the lower half is than the upper: the step between them is rounded by the radius, or by this if it is less. */
  wider: 16,
  bottom: 96,
  radius: 16,
  /** A part of the height of the view. */
  height: 0.4,
  margin: 0,
  /** The height of the button of a floor, at the most. */
  apart: 24,
  /** How wide the floor buttons and the ticks of the tilt are, and the rounding of the free side of a button. */
  to: 22,
  /** How long the ticks of the tilt are: the first and the last, and those between. */
  tickEnds: 22,
  tickBetween: 10,
  /** From the border to the base of the arrow of the floors and to the start of the ticks, in pixels. */
  gap: 0,
  /** The dot on the button of the floor of the node that the pointer is over: the least across, in pixels. */
  dot: 8,
  round: 4,
  /** The arrows: how long and how high. The tilt one is at the right edge, the floor one at the left. */
  arrow: [9, 10] as const,
}

/** Pixels and ms. */
export const POINTER = {
  /** A pointer that moved further than this was dragging. */
  slack: 5,
  /** How long a node takes to settle into its cell. */
  snap: 180,
  /** From the pointer to a cable that it still picks. */
  linkReach: 7,
}

/** The text in the corner, in pixels. */
export const HUD = {
  x: 16,
  y: 12,
  fontFamily: '"Noto Sans", system-ui, sans-serif',
  font: 14,
  line: 20,
  /** The frame rate is not to catch the eye. */
  alpha: 0.4,
}

/** The names of values around a selected node, in pixels. */
export const LEGEND = {
  fontFamily: '"Noto Sans", system-ui, sans-serif',
  letterSpacing: 1,
  font: 12,
  dot: 2.5,
  /** The least between the lines of one column. */
  apart: 18,
  /** Leader lines are this steep or steeper, in degrees. */
  angle: 30,
  /** Where the level lines start at the latest, in radii of the disc: past ports. */
  column: 1.6,
  /** From there to their ends. */
  line: 72,
}

/** The name and type of a node, in pixels. */
export const TAG = {
  fontFamily: '"Noto Sans", system-ui, sans-serif',
  letterSpacing: 1,
  font: 12,
  /** Between the text and the grid line under it. */
  lift: 3,
  /** The length of the edge on screen, in pixels, below which the type is only its abbreviation. Nothing is written where there is no room for the ring of a selected node. */
  abbreviate: 140,
  /** About how wide a letter is, in ems. */
  glyph: 0.62,
}

/**
 * The text of a tip lives in the rectangle between two parallel sides of its cell: the
 * cells have their corners up and down, so that is the full width of a cell, and as
 * high as the side. Sizes are in cells, pixels are of the texture it is drawn on.
 */
export const TIP = {
  /** The part of that rectangle that text may take. */
  fill: 0.9,
  /** Pixels for a cell of width. */
  pixels: 220,
  /** The most lines, and the largest and the smallest letters, in pixels. */
  lines: 4,
  maxFont: 60,
  minFont: 30,
  /** From one line to the next, in letter sizes. */
  leading: 1.4,
  /** The connection points and cables of a tip, as a part of the size of those of sound. */
  link: 0.5,
}

/** The name on a node, drawn on a texture this big. */
export const LABEL = {
  fontFamily: '"Noto Sans", system-ui, sans-serif',
  letterSpacing: 4,
  fontWeight: '400' as const,
  texture: 256,
  font: 68,
  /** For a name of more than 4 letters. */
  longFont: 58,
  /** The widest text, in pixels of the texture: a longer one gets smaller letters down to `minFont`, and then an ellipsis. */
  width: 190,
  minFont: TIP.minFont,
}

export const SLIDER = {
  fontFamily: '"Noto Sans", system-ui, sans-serif',
  fontWeight: '400' as const,
  font: 58,
  texture: 256,
}

/** Taking hold of the picture of a node and of the arcs around it. */
/** The top-down map of a spatial panner. */
export const MAP = {
  /** Units of space from the listener to the edge of the map, on each side. */
  reach: 10,
  /** The listener's triangle: its half width and its height, in discs. */
  ear: 0.06,
  /** Corners of the ring of the reference distance. */
  ring: 48,
}

export const KNOB = {
  /** The middle of a disc, as a part of its radius, is the picture. */
  picture: 0.66,
  /** Pixels across a whole axis, for one dB, and for one cent. */
  across: 240,
  perDb: 6,
  perCent: 0.1,
  /** From one type to the next, on its name in the legend. */
  perType: 30,
  /** For a dB of the threshold of a compressor. */
  perThreshold: 2.4,
  /** For an octave of an oscillator. */
  octave: 60,
  /** For the whole bar of a gain. */
  bar: 200,
  /** How far from an arc a press still takes it, in radii and in degrees. */
  reach: 0.17,
  margin: 8,
}

/** Sizes of pictures are in discs: the rim of a node is 1 from its middle. */
const part = 1 / 122

export const PICTURE = {
  /** Half the width and height of the picture in the middle. */
  wide: 76 * part,
  high: 52 * part,
  /** The width of the curve, of the line of no change, and of an arc. */
  curve: 7 * part,
  level: 3 * part,
  track: 9 * part,
  /** The radius of the dot on a curve and of that at the end of an arc. */
  dot: 9 * part,
  end: 8 * part,
  /** How much of the room of a bar of a waveform is filled. */
  filled: 0.3,
  /** How much of its room the cap of a peak is wide, about the middle of the stripe: 1 reaches the caps beside it. */
  cap: 0.6,
  /** The thickness of a cap, and half the height of a stripe of silence: `level` for the buffer only. */
  capHigh: 4 * part,
  /** The width of the mark of the type in use, and of the others. */
  /** From the end of the axis to where the gain of a shelf is shown, 0 to 1. */
  shelf: 0.06,
  /** How much of the height a wave swings. */
  swing: 0.8,
  /** Half the width of the bar of a gain, and the size of what points at its value. */
  bar: 14 * part,
  pointer: 18 * part,
  mark: 14 * part,
  otherMark: 8 * part,
}

/**
 * The controls around a picture: how far from the middle, and between which angles, in
 * degrees as on screen, 0 to the right and 90 down.
 */
export const ARCS = {
  /** Q of a filter, the frequency of an oscillator. */
  lower: { radius: 0.82, from: 140, to: 40 },
  type: { radius: 0.82, from: 245, to: 295 },
  /** The beats of a bar of a transport, left to right: the bottom of the disc, as wide as the types above. */
  beats: { radius: 0.82, from: 115, to: 65 },
  /** The attack of a compressor: the lower one is its release. */
  upper: { radius: 0.82, from: 220, to: 320 },
  /** Outside the disc, and only on a selected node: half way from its rim to its ring. */
  detune: { radius: (1 + BALL.radius / NODE.radius) / 2, from: 235, to: 305 },
}

/** The sign on a node, in discs. */
export const ICON = {
  /** The width of its lines, and the size of the head of an arrow. */
  stroke: 0.09,
  head: 0.19,
  /** Pieces of a bend. */
  segments: 24,
  /** The rays of a module: how many, and how long at most: the rim less a gap, from the circle plus a gap. */
  ray: { count: 12, wam: 9, max: 0.3 },
  /** From one bar of a waveform to the next, and how much of that it fills. */
  bar: 0.076,
  fill: 0.6,
  /** A split or a merge: how far the lines reach, where the bar is, the lines' spacing, the bar's length, and the bend. */
  /** A hub, for a node made of others: the circle at its middle, one for each, how far they are, the line, and how many are drawn. */
  hub: { centre: 0.15, satellite: 0.08, reach: 0.5, line: 0.05, most: 12 },
  /**
   * A convolver: the radius of the circles of its channels, which is a quarter of the width of
   * a pill, their line, how far apart the pills are, and where the circles are.
   */
  convolver: { radius: 0.09, line: 0.045, gap: 0.3, reach: 0.5 },
  fan: { reach: 0.45, bar: -0.05, spacing: 0.2, height: 1, least: 0.4, round: 0.16 },
}

/** The button of a clip, which blinks while it plays. */
export const CLIP = {
  /** Beats in a cycle of its clock, which it blinks to: it is lit for the first half of each. */
  beats: 4,
}

/** The keys on a keyboard, in discs. */
export const KEYS = {
  /** From the end of the pill to the first key: inside the straight part, and a little past it. */
  inset: 0.56,
  gap: 1 / 64,
}

/** The technical view: boxes on a grid of rows. */
export const TECH = {
  /** Rows of a header, and the width of a letter in rows. */
  header: 1,
  /** The width of a letter in rows, a little more than it takes, and the least room between a name and a type. */
  charWidth: 0.38,
  between: 2,
  /** The row between the header and the params, with a line in the middle. */
  separator: 1,
  /** Characters kept for a value, so that a new value never changes the size. */
  valueChars: 8,
  /** The room for the text of a tip or an info: letters in a line, and lines. It never changes the size. */
  textChars: 24,
  textRows: 3,
  /** The least free rows between two boxes, and the rows that one world unit of the honeycomb is. */
  gap: 3,
  scale: 10,
  /** Boxes are wide and low: the honeycomb is squeezed this much up and down. */
  squash: 0.5,
  /** How near a pointer must be to a connection point, in pixels. */
  reach: 14,
  /** From a corner of a box to the nearest middle of a port on its top or bottom. */
  corner: 1,
  /** Dents in a group outline that are narrower than this many rows are filled. */
  dent: 5,
  /** The dashes of outlines: how long, and how far apart, in rows. */
  dash: 0.5,
  dashGap: 0.4,
  /** Round a selected box: how far off, which is also how round, in rows. */
  mark: 0.625,
  /** The dashes of the selection are denser, and march: dash and gap in rows, dashes a second. */
  markDash: 0.3,
  markGap: 0.2,
  markSpeed: -0.9,
  /** How far a group outline is from its boxes, and how round its outer corners are, in rows. */
  groupPad: 1.25,
  groupRound: 1,
  /** How round the corners are that turn into a group outline, in rows. */
  inner: 0.5,
  /** The least between the middles of two ports along a side, in rows. */
  portGap: 1.2,
  /** Rows of the grid beyond the outermost boxes. */
  around: 4,
  /** The least size of a cell of the grid on screen, in pixels: past it only every 5th or 25th line is drawn. */
  cell: 16,
  /** Rounds of moving boxes towards their centre. */
  passes: 12,
  /** Pixels of a drag that take a value from nothing to the top of its scale. */
  drag: 240,
  /** The height of a row in the world, the pixels of a row of text, and the letter as a part of it. */
  row: 0.25,
  pixels: 40,
  font: 0.62,
  /** The room before the first and after the last letter, in rows. */
  pad: 0.5,
  /** Most textures kept before those not shown are dropped. */
  textures: 400,
}
