// The signs of types of node that have no picture of their values: in place of a name.
// In discs, y up, as all pictures.
import { ICON } from '../config.ts'
import { lineData, outlinePoints, polygonData, rectData, type Mesh, type Point } from '../solid.ts'
import type { Palette, Theme } from '../theme.ts'
import type { Shape } from './shape.ts'

const stroke = (points: Point[]) => lineData(points, ICON.stroke)

/** A part of a circle around `x`, between two angles in degrees. */
const bend = (x: number, radius: number, from: number, to: number) =>
  stroke(
    Array.from({ length: ICON.segments + 1 }, (_, i): Point => {
      const angle = ((from + ((to - from) * i) / ICON.segments) * Math.PI) / 180
      return [x + radius * Math.cos(angle), radius * Math.sin(angle)]
    }),
  )

/** The same part of a circle in `count` dashes, each of them `fill` of its share and in the middle of it. */
const dashed = (x: number, radius: number, from: number, to: number, count: number, fill = 0.6) =>
  Array.from({ length: count }, (_, k) => {
    const share = (to - from) / count
    const start = from + share * k + (share * (1 - fill)) / 2
    return bend(x, radius, start, start + share * fill)
  })

/** The head of an arrow alone, with its tip at `x` and pointing to the right, or to the left with a negative `size`. */
const chevron = (x: number, size = 0.5, high = 0.5) =>
  stroke([
    [x - size, high],
    [x, 0],
    [x - size, -high],
  ])

/** A line to the right with its head. */
const arrow = (from: number, to: number) => [
  stroke([
    [from, 0],
    [to, 0],
  ]),
  stroke([
    [to - ICON.head, ICON.head],
    [to, 0],
    [to - ICON.head, -ICON.head],
  ]),
]

/** Half the height of each bar of a waveform, from the left. */
const BARS = [0.08, 0.2, 0.34, 0.18, 0.42, 0.3, 0.46, 0.24, 0.36, 0.16, 0.28, 0.12, 0.06]

/** A gear: a small outlined circle, and around it, a line's width away, a ring of 12 dashes. */
export function gear(turn = 0): Mesh[] {
  const inner = 0.3
  const ring = inner + 2 * ICON.stroke
  const dashes = 9
  // an outline, whose outer edge is at `inner`
  const middle = inner - ICON.stroke / 2
  const made: Mesh[] = [
    stroke(
      Array.from({ length: 25 }, (_, i): Point => {
        const angle = (i * 2 * Math.PI) / 24
        return [middle * Math.cos(angle), middle * Math.sin(angle)]
      }),
    ),
  ]
  for (let i = 0; i < dashes; i++) {
    const from = (i * 360) / dashes + turn
    made.push(
      stroke(
        Array.from({ length: 5 }, (_, k): Point => {
          const angle = ((from + (k * 17) / 4) * Math.PI) / 180
          return [ring * Math.cos(angle), ring * Math.sin(angle)]
        }),
      ),
    )
  }
  return made
}

/**
 * A sun, for a module: the circle of the gear and its rays (`ICON.ray.count`, or as many as are asked
 * for) along its radii, one gap of the gear away from it. A ray is at most `ICON.ray.max` long, and `pulse`, 0 to 1, makes it from half of that
 * to all of it. The farthest end is as far from the rim as the nearest is from the circle.
 */
export function sunOf(turn: number, pulse: number, count = ICON.ray.count): Mesh[] {
  const from = 0.3 + 1.5 * ICON.stroke
  const to = from + ICON.ray.max * (0.5 + 0.5 * pulse)
  const rays = Array.from({ length: count }, (_, i) => {
    const angle = ((i * 360) / count + turn) * (Math.PI / 180)
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    return stroke([
      [from * c, from * s],
      [to * c, to * s],
    ])
  })
  return [gear(0)[0]!, ...rays]
}

/** A circle drawn as a line, `radius` to the middle of the line. */
const ring = (x: number, y: number, radius: number, width: number) =>
  lineData(
    Array.from({ length: 25 }, (_, i): Point => {
      const angle = (i * 2 * Math.PI) / 24
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
    }),
    width,
  )

/**
 * A hub: a circle with a smaller one for each node that it is made of, around it and joined
 * to it. The first is at the top. `turn` is degrees.
 */
function hub(count: number, turn = 0): Mesh[] {
  const { centre, satellite, reach, line, most } = ICON.hub
  const n = Math.min(most, Math.max(0, Math.round(count)))
  const made: Mesh[] = [ring(0, 0, centre, line)]
  for (let i = 0; i < n; i++) {
    const angle = ((90 + (i * 360) / n + turn) * Math.PI) / 180
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    made.push(
      lineData(
        // from the middle of the line of one ring to that of the other: the ends are inside them
        [
          [c * centre, s * centre],
          [c * (reach - satellite), s * (reach - satellite)],
        ],
        line,
      ),
      ring(c * reach, s * reach, satellite, line),
    )
  }
  return made
}

/**
 * One line in, and a bar that fans out into `count` lines out, the first and the last
 * bending off the bar. Mirrored for a merge. The bar's length follows the count.
 */
function fan(count: number, merge: boolean): Mesh[] {
  const flip = merge ? -1 : 1
  const at = (x: number, y: number): Point => [flip * x, y]
  const { reach, bar, spacing } = ICON.fan
  const n = Math.max(1, Math.round(count))
  if (n === 1) return [stroke([at(-reach, 0), at(reach, 0)])]
  const height = Math.min(ICON.fan.height, Math.max(ICON.fan.least, (n - 1) * spacing))
  const gap = height / (n - 1)
  // a crowd gets thinner lines, so that they stay apart
  const width = Math.min(ICON.stroke, gap * 0.6)
  const line = (points: Point[]) => lineData(points, width)
  const round = Math.min(gap, height / 2, ICON.fan.round)
  const top = height / 2
  const corner = (cx: number, cy: number, from: number, to: number) =>
    Array.from({ length: ICON.segments / 2 + 1 }, (_, i): Point => {
      const angle = ((from + ((to - from) * i) / (ICON.segments / 2)) * Math.PI) / 180
      return at(cx + round * Math.cos(angle), cy + round * Math.sin(angle))
    })
  const made: Mesh[] = [
    line([at(-reach, 0), at(bar, 0)]),
    // from the end of the first line, around the bar and out at the last
    line([
      at(reach, top),
      // the bend starts at the end of the straight part
      ...corner(bar + round, top - round, 90, 180),
      ...corner(bar + round, -top + round, 180, 270),
      at(reach, -top),
    ]),
  ]
  for (let i = 1; i < n - 1; i++) {
    const y = top - i * gap
    made.push(line([at(bar, y), at(reach, y)]))
  }
  return made
}

/** The channels of a convolver: of what comes in, and of its response (buffer). 0 is none. */
export interface Matrix {
  input: number
  buffer: number
}

/**
 * What a convolver does with them, as the spec has it: the response is of 1, 2 or 4 channels
 * (an odd count is the nearest below), the input of 1 or 2. A mono response on a stereo input
 * has a pill for the first channel only. The output is mono only
 * for mono in and mono response. Without a response nothing is in action: `empty`.
 */
export function matrixOf({ input, buffer }: Matrix) {
  const inputs = input >= 2 ? 2 : 1
  const response = buffer >= 4 ? 4 : buffer >= 2 ? 2 : 1
  return {
    inputs,
    pills: response,
    outputs: inputs === 1 && response === 1 ? 1 : 2,
    empty: buffer < 1,
  }
}

/**
 * Circles for the channels in and out, pills for those of the response, and a line from each
 * channel in to the pills that it goes through, and from each pill to the channel out that it
 * is added to. A stereo input meets a response of 4 as left, right, left, right.
 */
function convolver(matrix: Matrix): Mesh[] {
  const { radius, line, gap, reach } = ICON.convolver
  const { inputs, pills, outputs } = matrixOf(matrix)
  // centres, top to bottom, of n of them
  const column = (n: number, spread = gap) =>
    Array.from({ length: n }, (_, i) => ((n - 1) / 2 - i) * spread)
  const inY = column(inputs, pills === 4 ? 2 * gap : gap)
  // a single pill on a stereo input is by the first channel, and the second is left out
  const pillY = pills < inputs ? inY.slice(0, pills) : column(pills)
  const outY = column(outputs, pills === 4 ? 2 * gap : gap)
  const made: Mesh[] = []
  const circle = (x: number, y: number) => made.push(ring(x, y, radius - line / 2, line))
  for (const y of inY) circle(-reach, y)
  for (const y of outY) circle(reach, y)
  // the pills: `radius` of straight to each side of the middle makes them 4 radii wide
  const outline = outlinePoints(radius, radius - line / 2, ICON.segments)
  for (const y of pillY) {
    made.push(
      lineData(
        outline.map(([x, v]): Point => [x, v + y]),
        line,
      ),
    )
  }
  /** From a circle's edge to a pill's end, along the way between them. */
  const join = (from: Point, to: Point) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    made.push(
      lineData(
        [[from[0] + ux * (radius - line / 2), from[1] + uy * (radius - line / 2)], to],
        line,
      ),
    )
  }
  const end = 2 * radius - line / 2
  for (let p = 0; p < pills; p++) {
    // the channel in that a pill takes
    const source = inputs === 1 ? 0 : pills === 4 ? Math.floor(p / 2) : p
    join([-reach, inY[source]!], [-end, pillY[p]!])
    // and the channel out that it goes to
    const sink = outputs === 1 ? 0 : p % 2
    made.push(
      lineData(
        [
          [end, pillY[p]!],
          [reach - radius + line / 2, outY[sink]!],
        ],
        line,
      ),
    )
  }
  return made
}

const icons: Record<string, (turn: number, channels: number, matrix: Matrix) => Mesh[]> = {
  ConvolverNode: (_, __, matrix) => convolver(matrix),
  ChannelSplitterNode: (_, channels) => fan(channels, false),
  ChannelMergerNode: (_, channels) => fan(channels, true),
  // out of a circle that is open to the right, about the middle of the circle
  AudioDestinationNode: () => [bend(0, 0.4, 40, 320), ...arrow(-0.04, 0.6)],
  // the output turned around: into a circle that is open to the left
  MediaStreamAudioSourceNode: () => [...dashed(0, 0.4, 140, -140, 5), ...arrow(-0.5, 0.14)],
  // the output, with its circle in dashes: a stream is made of pieces
  MediaStreamAudioDestinationNode: () => [...dashed(0, 0.4, 40, 320, 5), ...arrow(-0.04, 0.6)],
  // the input, with a head of an arrow in place of the circle: an element is a file or a stream that plays
  MediaElementAudioSourceNode: () => [chevron(0.5), ...arrow(-0.5, 0.14)],
  // a call and its answer: <>
  ScriptProcessorNode: () => [chevron(-0.6, -0.5), chevron(0.6)],
  // into a call: ->()
  Instrument: () => [...arrow(-0.5, -0.04), bend(0.56, 0.42, 135, 225), bend(0.1, 0.42, -45, 45)],
  Clip: () => [
    polygonData([
      [-0.22 + 0.02, 0.34],
      [-0.22 + 0.02, -0.34],
      [0.38 + 0.02, 0],
    ]),
  ],
  // a circle, which a recorder fills while a take is on
  Recorder: () => [bend(0, 0.4 - ICON.stroke / 2, 0, 360)],
  AudioWorkletNode: (turn) => gear(turn),
  AudioBufferSourceNode: () =>
    BARS.map((high, i) =>
      rectData((i - BARS.length / 2) * ICON.bar, -high, ICON.bar * ICON.fill, 2 * high),
    ),
}

/** The shapes of the sign of a node made of `count` others. */
export function hubOf(count: number, palette: Palette, turn = 0): Shape[] {
  return hub(count, turn).map((mesh, i) => ({
    key: `icon${i}`,
    color: palette.text,
    layer: 1,
    ...mesh,
  }))
}

/**
 * The shapes of the sign of a type, if it has one. `turn` is degrees, for a sign that
 * turns, `channels` the outlets of a split or the inlets of a merge, `matrix` for a convolver.
 */
export function iconOf(
  type: string,
  theme: Theme,
  turn = 0,
  channels = 6,
  matrix: Matrix = { input: 1, buffer: 0 },
  /** The sign as a node shows it that is not yet what it is for, such as a buffer source without a buffer. */
  waiting = false,
): Shape[] | undefined {
  const palette = theme.palette(type)
  const dim = waiting || type === 'Clip' || (type === 'ConvolverNode' && matrixOf(matrix).empty)
  return icons[type]?.(turn, channels, matrix).map((mesh, i) => ({
    key: `icon${i}`,
    // a clip is not to be played until the code runs, nor a convolver without a response
    color: dim ? palette.offText : palette.text,
    layer: 1,
    ...mesh,
  }))
}
