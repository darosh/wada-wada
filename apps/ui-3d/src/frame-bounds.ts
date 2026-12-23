// The part of the xy plane that the camera is framed on.

/** A rectangle in the world, y up. */
export interface Extent {
  x1: number
  y1: number
  x2: number
  y2: number
}

export const joinExtents = (a: Extent | undefined, b: Extent): Extent =>
  a
    ? {
        x1: Math.min(a.x1, b.x1),
        y1: Math.min(a.y1, b.y1),
        x2: Math.max(a.x2, b.x2),
        y2: Math.max(a.y2, b.y2),
      }
    : b

/**
 * What to frame: the extent of the scene when it has one, with its rows round the boxes
 * already, else the middles of the nodes. Gives the middle, the size and the margin round it.
 */
export function boundsOf(
  scene: { centers: ReadonlyMap<string, { x: number; y: number }>; extent?: Extent },
  margin: number,
) {
  let box = scene.extent
  if (!box)
    for (const { x, y } of scene.centers.values())
      box = joinExtents(box, { x1: x, y1: y, x2: x, y2: y })
  if (!box) return { x: 0, y: 0, width: 0, height: 0, pad: margin }
  return {
    x: (box.x1 + box.x2) / 2,
    y: (box.y1 + box.y2) / 2,
    width: box.x2 - box.x1,
    height: box.y2 - box.y1,
    // the grid is a few rows wider than the boxes: half the margin is enough
    pad: scene.extent ? margin / 2 : margin,
  }
}
