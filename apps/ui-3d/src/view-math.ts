// What the 3D view works out from its state, apart from the picture.

import { namedGroupsOf } from './group.ts'
import { cellsOf } from './footprint.ts'
import { cellKey, type Hex } from './hex.ts'
import type { ViewState } from './hud-text.ts'
import type { Scene } from './scene.ts'

/** Changes when nodes, links, saved places or the text of a tip do, in whatever order they come. */
export const signature = ({ graph, cells }: ViewState) =>
  JSON.stringify([
    cells ?? {},
    graph.nodes
      .map(
        (n) =>
          `${n.id} ${n.type} ${n.inputs} ${n.outputs}${n.event?.kind === 'tip' ? ` ${JSON.stringify(n.event.text)}` : ''}`,
      )
      .toSorted((a, b) => a.localeCompare(b)),
    graph.edges
      .map((e) => `${e.id} ${e.from} ${e.to} ${e.kind} ${e.param} ${e.output} ${e.input}`)
      .toSorted((a, b) => a.localeCompare(b)),
  ])

/** The port that a cable lands on when it is let go on a node and not on a port: notes and the clock have their own. */
export const inletOf = (from: string | undefined) =>
  from === 'out:note' ? 'in:note' : from === 'out:clock' ? 'in:clock' : 'in:0'

/** Only a cable of notes or of the clock says its ports: the others are of sound. */
export const sayPorts = (from: string | undefined, to: string) =>
  ['out:note', 'out:clock'].includes(from ?? '') || ['in:note', 'in:clock'].includes(to)

export const isOutput = (_node: string, port: { kind: string }) => port.kind === 'out'

/** How far the view sees to the side per unit of distance, for a field of view in degrees. */
export const slopeOf = (fov: number) => Math.tan((fov * Math.PI) / 360)

/** The groups with their cells, and whether one is lit: a member is selected or under the pointer, or the pointer is over a cell. */
export function litGroupsOf(
  scene: Scene,
  now: ViewState,
  overCell: Hex | undefined,
  floor: number,
) {
  const chosen = new Set([...now.selected, scene.hoveredNode])
  return namedGroupsOf(now.graph).flatMap(({ name, ids }) => {
    // the members on one floor are one outline
    const levels = [...new Set(ids.map((id) => scene.floorOf(id)))]
    return levels.map((n) => {
      const cells = ids
        .filter((id) => scene.floorOf(id) === n)
        .flatMap((id) => {
          const anchor = scene.cells.get(id)
          return anchor ? cellsOf(anchor, scene.widthOf(id)) : []
        })
      return {
        name,
        cells,
        z: scene.zOf(n),
        floor: n,
        chosen:
          ids.some((id) => chosen.has(id)) ||
          (overCell !== undefined &&
            n === floor &&
            cells.some((c) => cellKey(c) === cellKey(overCell))),
      }
    })
  })
}
