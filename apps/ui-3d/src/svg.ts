// The pictures of nodes as SVG: the shapes of a node, flat, as they are on the disc.
import { LABEL, NODE } from './config.ts'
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

export interface Body {
  /** The colours of the face plate and of its outline. */
  cap: string
  ring: string
  /** From the middle to the end of the node, in discs: 1 for a disc, more for a pill. */
  reach?: number
}

export interface Options {
  /** The height in pixels. */
  size?: number
  /** The plate and outline behind the picture. */
  body?: Body
  /** A name in letters across the middle, for a node that has no picture. */
  label?: { text: string; color: string }
}

/** The outline's width: the bevel of a body, in discs. */
const RIM = NODE.bevel / NODE.radius

/** What a label is written with, as the view's: its size in discs, as 256 pixels of its texture are 2 discs. */
const LETTERS = {
  size: (LABEL.font / LABEL.texture) * 2,
  spacing: (LABEL.letterSpacing / LABEL.texture) * 2,
  long: (LABEL.longFont / LABEL.texture) * 2,
}

/** A pill, or a disc where `reach` is 1, in this colour, this much smaller on every side. */
const plate = (reach: number, inset: number, fill: string) =>
  `<rect x="${number(-reach + inset)}" y="${number(-1 + inset)}" width="${number(2 * (reach - inset))}" height="${number(2 * (1 - inset))}" rx="${number(1 - inset)}" fill="${fill}"/>`

/** The picture of a node, the shapes in order of their layers: square, or for a wide node as wide as it is. */
export function svgOf(shapes: readonly Shape[], { size = 64, body, label }: Options = {}): string {
  const reach = body?.reach ?? 1
  const paths = shapes
    .filter((shape) => shape.positions.every(Number.isFinite) && shape.indices.length >= 3)
    .map((shape, order) => ({ shape, order }))
    .toSorted((a, b) => a.shape.layer - b.shape.layer || a.order - b.order)
    .map(({ shape }) => `<path fill="${shape.color}" d="${pathOf(shape)}"/>`)
  const behind = body ? [plate(reach, 0, body.ring), plate(reach, RIM, body.cap)] : []
  const letters = label
    ? [
        // shorter letters for a name of more than 4, as in the view
        `<text text-anchor="middle" dominant-baseline="central" fill="${label.color}" font-family="${LABEL.fontFamily.replaceAll('"', "'")}" font-size="${number(label.text.length > 4 ? LETTERS.long : LETTERS.size)}" letter-spacing="${number(LETTERS.spacing)}">${label.text}</text>`,
      ]
    : []
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${number(-reach)} -1 ${number(2 * reach)} 2" width="${number(size * reach)}" height="${size}">` +
    `${[...behind, ...paths, ...letters].join('')}</svg>\n`
  )
}
