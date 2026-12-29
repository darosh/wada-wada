// The pictures of nodes as SVG: the shapes of a node, flat, as they are on the disc.
import { LABEL, NODE, PICTURE, RING } from './config.ts'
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
  /** Instead of a plate: a filled rectangle with a dashed outline, `width` by `height` in discs, as the outline of a tip. */
  dashed?: { width: number; height: number; color: string; fill: string }
  /** A name across the middle, for a node that has no picture: the outlines of its letters. */
  label?: { path: string; color: string }
}

/** The outline's width: the bevel of a body, in discs. */
const RIM = NODE.bevel / NODE.radius

/** The dashes of a tip's outline, in discs, and the width of the line: thinner than the rim of a body. */
const DASH = {
  on: (RING.period * RING.fill) / NODE.radius,
  off: (RING.period * (1 - RING.fill)) / NODE.radius,
  line: RIM / 2,
  /** Room around it. */
  margin: 0.15,
}

/** What a label is written with, as in the view: its sizes in discs, as 256 pixels of its texture are 2 discs. */
export const LETTERS = {
  size: (LABEL.font / LABEL.texture) * 2,
  // tighter than in the view: an icon is small
  spacing: (LABEL.letterSpacing / LABEL.texture) * 2 * 0.25,
  long: (LABEL.longFont / LABEL.texture) * 2,
}

/** The id of the clip of waves that drift. */
const CLIP = 'wave'

/** A pill, or a disc where `reach` is 1, in this colour, this much smaller on every side. */
const plate = (reach: number, inset: number, fill: string) =>
  `<rect x="${number(-reach + inset)}" y="${number(-1 + inset)}" width="${number(2 * (reach - inset))}" height="${number(2 * (1 - inset))}" rx="${number(1 - inset)}" fill="${fill}"/>`

/** The picture of a node, the shapes in order of their layers: square, or for a wide node as wide as it is. */
export function svgOf(
  shapes: readonly Shape[],
  { size = 64, body, dashed, label }: Options = {},
): string {
  const reach = body?.reach ?? 1
  const [across, high] = dashed
    ? [dashed.width / 2 + DASH.margin, dashed.height / 2 + DASH.margin]
    : [reach, 1]
  const paths = shapes
    .filter((shape) => shape.positions.every(Number.isFinite) && shape.indices.length >= 3)
    .map((shape, order) => ({ shape, order }))
    .toSorted((a, b) => a.shape.layer - b.shape.layer || a.order - b.order)
    .map(({ shape }) => {
      const path = `<path fill="${shape.color}" d="${pathOf(shape)}"/>`
      // a wave that drifts is cut at the edges of the picture, as the view's shader does
      return shape.drift ? `<g clip-path="url(#${CLIP})">${path}</g>` : path
    })
  const behind = body ? [plate(reach, 0, body.ring), plate(reach, RIM, body.cap)] : []
  if (dashed)
    behind.push(
      `<rect x="${number(-dashed.width / 2)}" y="${number(-dashed.height / 2)}" width="${number(dashed.width)}" height="${number(dashed.height)}" fill="${dashed.fill}" stroke="${dashed.color}" stroke-width="${number(DASH.line)}" stroke-dasharray="${number(DASH.on)} ${number(DASH.off)}"/>`,
    )
  const clip = shapes.some((shape) => shape.drift)
    ? [
        `<clipPath id="${CLIP}"><rect x="${number(-PICTURE.wide)}" y="-1" width="${number(2 * PICTURE.wide)}" height="2"/></clipPath>`,
      ]
    : []
  const letters = label ? [`<path fill="${label.color}" d="${label.path}"/>`] : []
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${number(-across)} ${number(-high)} ${number(2 * across)} ${number(2 * high)}" width="${number((size * across) / high)}" height="${size}">` +
    `${[...clip, ...behind, ...paths, ...letters].join('')}</svg>\n`
  )
}
