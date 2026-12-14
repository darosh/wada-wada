// The signs of types of node that have no picture of their values: in place of a name.
// In discs, y up, as all pictures.
import { ICON } from '../config.ts'
import { lineData, polygonData, rectData, type Mesh, type Point } from '../solid.ts'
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
function gear(turn = 0): Mesh[] {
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

const icons: Record<string, (turn: number, channels: number) => Mesh[]> = {
  ChannelSplitterNode: (_, channels) => fan(channels, false),
  ChannelMergerNode: (_, channels) => fan(channels, true),
  // out of a circle that is open to the right, about the middle of the circle
  AudioDestinationNode: () => [bend(0, 0.4, 40, 320), ...arrow(-0.04, 0.6)],
  // into a call: ->()
  Instrument: () => [...arrow(-0.5, -0.04), bend(0.56, 0.42, 135, 225), bend(0.1, 0.42, -45, 45)],
  Clip: () => [
    polygonData([
      [-0.22, 0.34],
      [-0.22, -0.34],
      [0.38, 0],
    ]),
  ],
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
 * turns, `channels` the outlets of a split or the inlets of a merge.
 */
export function iconOf(type: string, theme: Theme, turn = 0, channels = 6): Shape[] | undefined {
  const palette = theme.palette(type)
  return icons[type]?.(turn, channels).map((mesh, i) => ({
    key: `icon${i}`,
    // a clip is not to be played until the code runs
    color: type === 'Clip' ? palette.offText : palette.text,
    layer: 1,
    ...mesh,
  }))
}
