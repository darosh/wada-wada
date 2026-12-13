// A wave shaper: the curve that it applies, with light axes, and how it oversamples.
import type { NodeLive } from '@wada-wada/graph'
import { ICON, PICTURE } from '../config.ts'
import { rectData, ribbonData, type Point } from '../solid.ts'
import { informs } from './info.ts'

interface Shaper {
  /** From input -1 to 1, or none set. */
  curve?: number[]
  oversample: string
}

export const shaper = informs<Shaper>({
  read: ({ curve, settings }: NodeLive) => ({
    ...(curve && { curve }),
    oversample: String(settings.oversample?.value ?? 'none'),
  }),
  shapes({ curve }, { palette }) {
    const half = PICTURE.high
    const thin = PICTURE.level
    const points = curve ?? [-1, 1]
    const line = points.map((y, i): Point => [
      ((2 * i) / (points.length - 1) - 1) * half,
      Math.max(-1, Math.min(1, y)) * half,
    ])
    return [
      {
        key: 'axis x',
        color: palette.track,
        layer: 0,
        ...rectData(-half, -thin / 2, 2 * half, thin),
      },
      {
        key: 'axis y',
        color: palette.track,
        layer: 0,
        ...rectData(-thin / 2, -half, thin, 2 * half),
      },
      {
        key: 'curve',
        color: curve ? palette.text : palette.offText,
        layer: 1,
        ...ribbonData(line, ICON.stroke / 2),
      },
    ]
  },
  anchors: ({ oversample }) => [
    {
      param: 'oversample',
      text: `oversample ${oversample}`,
      x: 0.5,
      y: 0.5,
      slot: { side: 'right', level: 0.9 },
    },
  ],
})
