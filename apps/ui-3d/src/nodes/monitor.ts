// A MIDI monitor: the notes that are sent to it, as they come, as bars that move left. Pitch
// is up, and a note that is held reaches to the right edge. It only tells, and keeps what
// happened lately, so it has nothing to show of what was before the page was opened.
import { rectData } from '../solid.ts'
import { informs } from './info.ts'
import type { Shape } from './shape.ts'

/** A note, when it started and when it ended, in seconds of playing. Not ended: `null`. */
export type Played = readonly [note: number, from: number, to: number | null]

interface Monitor {
  log: readonly Played[]
}

/** How many seconds fit in the picture, and how long a note is kept. */
export const WINDOW = 6

/** The picture is this wide and high, in discs, and its lines are this thick. */
const HALF = { x: 0.7, y: 0.4 }
const LINE = 0.015
/** Fewest semitones it shows, and the most room for one row. */
const SPAN = 12
const ROW = 0.09

/** The bars of the notes that are still in the window, at this time. */
export function barsOf(log: readonly Played[], time: number) {
  const width = 2 * HALF.x
  const near = log.filter(([, from, to]) => from <= time && time - (to ?? time) <= WINDOW)
  const notes = near.map(([note]) => note)
  const low = Math.min(...notes)
  const high = Math.max(...notes)
  const span = Math.max(SPAN, high - low + 1)
  // the notes are in the middle of what is shown
  const bottom = notes.length ? (low + high) / 2 - span / 2 : 0
  const row = Math.min(ROW, (2 * HALF.y - 2 * LINE) / span)
  const at = (t: number) => HALF.x - ((time - t) / WINDOW) * width
  return near.map(([note, from, to]) => {
    const left = Math.max(-HALF.x, at(from))
    const right = Math.max(left + 0.02, at(to ?? time))
    const middle = ((note - bottom - span / 2 + 0.5) * (2 * HALF.y - 2 * LINE)) / span
    return {
      note,
      held: to === null,
      x: left,
      y: middle - row / 2,
      width: right - left,
      height: row,
    }
  })
}

export const monitor = {
  ...informs<Monitor>({
    // not in the code and has no live values: the scene keeps the log
    read: () => undefined,
    moves: true,
    shapes({ log }, { theme, palette, time }): Shape[] {
      const frame = (key: string, x: number, y: number, width: number, height: number): Shape => ({
        key,
        color: palette.cap,
        layer: 0,
        ...rectData(x, y, width, height),
      })
      return [
        frame('top', -HALF.x, HALF.y - LINE, 2 * HALF.x, LINE),
        frame('bottom', -HALF.x, -HALF.y, 2 * HALF.x, LINE),
        frame('left', -HALF.x, -HALF.y, LINE, 2 * HALF.y),
        frame('right', HALF.x - LINE, -HALF.y, LINE, 2 * HALF.y),
        ...barsOf(log ?? [], time).map(({ held, x, y, width, height }, i): Shape => ({
          key: `note ${i}`,
          color: held ? theme.marker : palette.text,
          layer: 1,
          ...rectData(x, y, width, height),
        })),
      ]
    },
    anchors: () => [],
  }),
  // no `idle`: the scene would drop its values when playing starts, and with them the log
}
