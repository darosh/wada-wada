// The pictures of nodes as SVG: the shapes of a node, flat, as they are on the disc.
import type { Shape } from './nodes/shape.ts'

const number = (n: number) => String(Number(n.toFixed(3)))

/** One path of all the triangles of a shape, y flipped: meshes are y up, SVG is y down. */
function pathOf({ positions, indices }: Shape) {
  const at = (i: number) => `${number(positions[3 * i]!)} ${number(-positions[3 * i + 1]!)}`
  const parts: string[] = []
  for (let i = 0; i + 2 < indices.length; i += 3)
    parts.push(`M${at(indices[i]!)}L${at(indices[i + 1]!)}L${at(indices[i + 2]!)}Z`)
  return parts.join('')
}

/** A square picture of the disc, -1 to 1, the shapes in order of their layers. */
export function svgOf(shapes: readonly Shape[], size = 64): string {
  const paths = shapes
    .filter((shape) => shape.positions.every(Number.isFinite) && shape.indices.length >= 3)
    .map((shape, order) => ({ shape, order }))
    .toSorted((a, b) => a.shape.layer - b.shape.layer || a.order - b.order)
    .map(({ shape }) => `<path fill="${shape.color}" d="${pathOf(shape)}"/>`)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 2 2" width="${size}" height="${size}">` +
    `${paths.join('')}</svg>\n`
  )
}
