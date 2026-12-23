// An IIR filter: what it does to each frequency, drawn from its coefficients.
import type { NodeLive } from '@wada-wada/graph'
import { PICTURE, SEGMENTS } from '../config.ts'
import { rectData, lineData } from '../solid.ts'
import { iirResponseAt, sampled, type Coefficients } from './filter-response.ts'
import { place } from './filter.ts'
import { informs } from './info.ts'
import { spare } from './shape.ts'

export const iir = informs<Coefficients>({
  read: ({ coefficients }: NodeLive) => coefficients,
  shapes: (values, { palette }) => [
    // no change of level
    {
      key: 'level',
      color: palette.track,
      layer: 0,
      ...rectData(-PICTURE.wide, -PICTURE.level / 2, 2 * PICTURE.wide, PICTURE.level),
    },
    {
      key: 'curve',
      color: palette.text,
      layer: 1,
      ...lineData(
        spare(
          sampled((xs) => iirResponseAt(values, xs), SEGMENTS.curve).map((s) => place(s.x, s.db)),
          SEGMENTS.curve,
        ),
        PICTURE.curve,
      ),
    },
  ],
  anchors: () => [],
})
