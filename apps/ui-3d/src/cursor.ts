// The cursors of the view: small pictures, which the system moves without lag.
import type { Theme } from './theme.ts'

/** An arrow head at the end of a line, pointing the way `x,y` says. */
const head = (x: number, y: number, dx: number, dy: number) =>
  `M${x - 3 * dx - 3 * dy} ${y - 3 * dy - 3 * dx}L${x} ${y}L${x - 3 * dx + 3 * dy} ${y - 3 * dy + 3 * dx}`
const across = `M3 12H21${head(3, 12, -1, 0)}${head(21, 12, 1, 0)}`
const upDown = `M12 3V21${head(12, 3, 0, -1)}${head(12, 21, 0, 1)}`
const ring = (r: number) => `M${12 - r} 12a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const point = 'M4 3L4 18L8 14L11 21L14 20L11 13L17 13Z'

/** What each looks like on 24 by 24, where it points, and what it is without pictures. */
const cursors = {
  idle: { path: point, at: [4, 3], fallback: 'default' },
  select: { path: `${ring(7)}${ring(2)}`, at: [12, 12], fallback: 'pointer' },
  pan: {
    path: `${head(12, 3, 0, -1)}${head(12, 21, 0, 1)}${head(3, 12, -1, 0)}${head(21, 12, 1, 0)}`,
    at: [12, 12],
    fallback: 'grabbing',
  },
  rotate: {
    path: `M19 12a7 7 0 1 1 -7 -7${head(15, 5, 1, 0)}`,
    at: [12, 12],
    fallback: 'grabbing',
  },
  move: { path: `${across}${upDown}${ring(3)}`, at: [12, 12], fallback: 'move' },
  across: { path: across, at: [12, 12], fallback: 'ew-resize' },
  upDown: { path: upDown, at: [12, 12], fallback: 'ns-resize' },
  both: { path: `${across}${upDown}`, at: [12, 12], fallback: 'all-scroll' },
  disabled: { path: `${ring(8)}M6.3 6.3L17.7 17.7`, at: [12, 12], fallback: 'not-allowed' },
  play: { path: `${ring(7)}M10 8.5L16 12L10 15.5Z`, at: [12, 12], fallback: 'pointer' },
  turn: {
    path: `M19 12a7 7 0 1 1 -7 -7${head(15, 5, 1, 0)}${ring(1.5)}`,
    at: [12, 12],
    fallback: 'pointer',
  },
}

export type CursorName = keyof typeof cursors

export const cursorNames = Object.keys(cursors) as CursorName[]

/** One cursor as a picture, in a drawing of its own. */
const drawn = (name: CursorName, line: string, halo: string, cursor = cursors[name]) => {
  const stroke = (color: string, width: number) =>
    `<path d="${cursor.path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  // drawn twice: wide in the colour behind, so that it is told on what is of its colour
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${stroke(halo, 4)}${stroke(line, 1.6)}</svg>`
}

/** The value of the CSS `cursor` property. */
export function cursorCss(name: CursorName, { text, background, cursor }: Theme) {
  const { at, fallback } = cursors[name]
  const svg = drawn(name, cursor ?? text, background)
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${at[0]} ${at[1]}, ${fallback}`
}

/** The picture of a cursor for a table that explains them: the same in every theme. */
export function cursorImage(name: CursorName) {
  return `data:image/svg+xml,${encodeURIComponent(drawn(name, '#ffffff', '#1c1c1c'))}`
}

/** Puts a cursor on an element, and leaves it alone if it is there. */
export function setCursorOf(element: HTMLElement, name: CursorName, theme: Theme) {
  const css = cursorCss(name, theme)
  if (element.dataset.cursor === name && element.style.cursor === css) return
  element.dataset.cursor = name
  element.style.cursor = css
}
