// The signs of types of node that have no picture of their values: in place of a name.
// In discs, y up, as all pictures.
import { ICON } from '../config.ts'
import { lineData, polygonData, rectData, type Mesh, type Point } from '../solid.ts'
import type { Theme } from '../theme.ts'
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

const icons: Record<string, (turn: number) => Mesh[]> = {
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

/** The shapes of the sign of a type, if it has one. `turn` is degrees, for a sign that turns. */
export function iconOf(type: string, theme: Theme, turn = 0): Shape[] | undefined {
  const palette = theme.palette(type)
  return icons[type]?.(turn).map((mesh, i) => ({
    key: `icon${i}`,
    // a clip is not to be played until the code runs
    color: type === 'Clip' ? palette.offText : palette.text,
    layer: 1,
    ...mesh,
  }))
}
