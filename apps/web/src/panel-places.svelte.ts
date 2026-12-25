// Where the panels that float over the picture are: the first place of each, one apart from the
// others that are open, and where it was left after it was dragged.

export type First = 'top-center' | 'top-right'
export interface Point {
  x: number
  y: number
}
export interface Viewport {
  width: number
  height: number
}

/** How much of the header always stays on the screen, so that the panel can be taken again. */
export const KEEP = 48
/** From the first place of a panel to that of the next one that opens while it is open. */
export const CASCADE = 28
const MARGIN = 12

/** The first layer of the panels, and the last: the menu of the hexagon is above (40). */
export const FIRST_LAYER = 11
export const LAST_LAYER = 37

const kept = new Map<string, Point>()
/** The panels that are open, the one that was opened or touched last at the end. */
const order = $state<symbol[]>([])

/** The first place: at the top, in the middle or at the right, `index` cascades from there. */
export function firstPlace(first: First, width: number, viewport: Viewport, index = 0): Point {
  const x = first === 'top-right' ? viewport.width - width - MARGIN : (viewport.width - width) / 2
  return { x: x + index * CASCADE, y: MARGIN + index * CASCADE }
}

/** The place brought back so that the header can be taken: some of it is on the screen. */
export function clamp(at: Point, width: number, viewport: Viewport): Point {
  return {
    x: Math.min(viewport.width - KEEP, Math.max(KEEP - width, at.x)),
    y: Math.min(viewport.height - KEEP, Math.max(0, at.y)),
  }
}

/** The place moved, if it must be, so that all of the panel is on the screen when it fits. */
export function fit(at: Point, width: number, viewport: Viewport): Point {
  const room = (size: number, extent: number) =>
    size + 2 * MARGIN <= extent ? extent - size - MARGIN : undefined
  const max = room(width, viewport.width)
  return { x: max === undefined ? at.x : Math.max(MARGIN, Math.min(at.x, max)), y: at.y }
}

/** A panel is open: its token, and how many were open before it. */
export function enter(): { token: symbol; index: number } {
  const token = Symbol('panel')
  const index = order.length
  order.push(token)
  return { token, index }
}
export function leave(token: symbol) {
  const at = order.indexOf(token)
  if (at >= 0) order.splice(at, 1)
}
/** The panel was touched: it is above the others. */
export function raise(token: symbol) {
  const at = order.indexOf(token)
  if (at < 0 || at === order.length - 1) return
  order.splice(at, 1)
  order.push(token)
}
/**
 * The layer of a panel: the next one up for each that is touched later. The layer above it is
 * what is over it, such as the frame of a GUI, and so they go in twos.
 */
export const layerOf = (token: symbol) =>
  Math.min(LAST_LAYER, FIRST_LAYER + 2 * Math.max(0, order.indexOf(token)))

export const recall = (id: string | undefined) => (id === undefined ? undefined : kept.get(id))
export const remember = (id: string | undefined, at: Point) => {
  if (id !== undefined) kept.set(id, at)
}
export const forgetPlaces = () => {
  kept.clear()
  order.length = 0
}
