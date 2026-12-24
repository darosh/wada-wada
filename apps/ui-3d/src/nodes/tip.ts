// A tip: a text on the graph, for whoever reads it. It does nothing, and its text is in
// the metadata block of the code, where it is changed. It fills the rectangle between
// two parallel sides of its cell, not the disc of a node.
import { GRID, TIP } from '../config.ts'
import { informs } from './info.ts'

interface Tip {
  text: string
}

/** The rectangle for text, in cells: the width between two sides, and the side as height. */
export const TIP_BOX = {
  width: Math.sqrt(3) * GRID.cell * TIP.fill,
  height: GRID.cell * TIP.fill,
}

/** The same in pixels of the texture. */
export const TIP_PIXELS = {
  width: Math.round(TIP_BOX.width * TIP.pixels),
  height: Math.round(TIP_BOX.height * TIP.pixels),
}

/** Whether a node of this type says a text on a rectangle: a tip, or an info. */
export const saysText = (type: string) => type === 'Tip' || type === 'Info'

/** The same for the kind of the event of a node. */
export const saysKind = (kind: string | undefined) => kind === 'tip' || kind === 'info'

export interface Lettering {
  /** The size of the letters, in pixels. */
  size: number
  lines: string[]
}

/** The words broken into lines no wider than `room`, and a word that is too wide on a line of its own. */
function wrap(text: string, room: number, width: (line: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word
      if (!line || width(joined) <= room) line = joined
      else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}

/** The same, with a word that is too wide for a line broken between letters. */
function breaking(lines: string[], room: number, width: (line: string) => number) {
  return lines.flatMap((line) => {
    if (width(line) <= room) return [line]
    const parts: string[] = []
    let part = ''
    for (const letter of line) {
      if (part && width(part + letter) > room) {
        parts.push(part)
        part = ''
      }
      part += letter
    }
    return [...parts, part]
  })
}

/**
 * How big the letters of a text can be, and where the lines break: the largest size at
 * which no word is broken and the lines fit, then the same with words broken, and at
 * the smallest size what is left over of four lines ends in an ellipsis. A single short
 * word comes out big, a long text small.
 * `width` is how wide a line is at that size, in pixels.
 */
export function lettering(
  text: string,
  width: (line: string, size: number) => number,
  box = TIP_PIXELS,
): Lettering {
  const shown = text.trim() || '!'
  const fits = (lines: string[], size: number) =>
    lines.length <= TIP.lines && lines.length * size * TIP.leading <= box.height
  for (const breaks of [false, true])
    for (let size = TIP.maxFont; size >= TIP.minFont; size -= 2) {
      const of = (line: string) => width(line, size)
      let lines = wrap(shown, box.width, of)
      if (!lines.some((line) => of(line) > box.width) || breaks) {
        lines = breaking(lines, box.width, of)
        if (fits(lines, size)) return { size, lines }
      }
    }
  const size = TIP.minFont
  const of = (line: string) => width(line, size)
  const all = breaking(wrap(shown, box.width, of), box.width, of)
  const kept = all.slice(0, Math.min(TIP.lines, Math.floor(box.height / (size * TIP.leading))))
  let last = `${kept.at(-1)}…`
  while (last.length > 1 && of(last) > box.width) last = `${last.slice(0, -2)}…`
  return { size, lines: [...kept.slice(0, -1), last] }
}

export const tip = {
  ...informs<Tip>({
    // not in the code: the scene takes its text from the graph
    read: () => undefined,
    // no shapes: the text is a texture of the scene, and the outline is its ring
    shapes: () => [],
    anchors: () => [],
  }),
}
