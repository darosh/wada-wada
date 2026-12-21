// The names around the selected node, and the names and types along the cells of the nodes.

import type { View3D } from '@pixi/3d'
import { annotate, annotateOffers } from './annotate.ts'
import { GRID, NODE } from './config.ts'
import type { createHud } from './hud.ts'
import type { ViewState } from './hud-text.ts'
import { discOf } from './knob.ts'
import type { Scene } from './scene.ts'
import { toWorld, type Hex } from './hex.ts'
import { edgeTags, type Corner, type Tag } from './view-tags.ts'
import type { Vec3 } from './line.ts'

export type { Corner }

export interface LabelContext {
  view: View3D
  scene: Scene
  hud: ReturnType<typeof createHud>
  state: () => ViewState | undefined
  /** The screen place of a place in the world. */
  project: (at: Vec3) => Corner | undefined
  /** The floors that are not seen. */
  hidden: ReadonlySet<number>
  litGroups: (state: ViewState) => {
    name: string
    cells: Hex[]
    chosen: boolean
    z: number
    floor: number
  }[]
}

export function createLabels({
  view,
  scene,
  hud,
  state,
  project,
  hidden,
  litGroups,
}: LabelContext) {
  /** The names around the first selected node, if it has values to name. */
  let named: string[] = []
  function names(offered: ReadonlyMap<string, readonly string[]>) {
    const id = state()?.selected[0]
    const face = id === undefined ? undefined : scene.faceOf(id)
    const disc = face && discOf(view, scene, id!)
    let notes: ReturnType<typeof annotate> = []
    if (disc) {
      const { middle, radius } = disc
      const anchors = face.kind
        .anchors(face.values, scene.halfOf(id!) / NODE.radius)
        .map(({ param, text, x, y, slot, flat }) => ({
          param,
          text,
          slot,
          flat,
          disabled: face.off.has(param),
          x: middle.x + x * radius,
          y: middle.y + y * radius,
        }))
      notes = annotate(anchors, middle, radius, scene.halfOf(id!) / NODE.radius)
    }
    named = notes.map((n) => n.text)
    // the inputs on offer are named between those
    const inputs = [...offered].flatMap(([node, list]) => {
      const around = discOf(view, scene, node)
      if (!around) return []
      const arrows = list.flatMap((name) => {
        const world = scene.portAt(node, `param:${name}`)
        const at = world && project(world)
        return at ? [{ param: `port:${node}:${name}`, text: name, x: at.x, y: at.y }] : []
      })
      return annotateOffers(
        arrows,
        around.middle,
        around.radius,
        node === id ? notes : [],
        scene.halfOf(node) / NODE.radius,
      )
    })
    hud.annotate([...notes, ...inputs])
  }

  /** The lower left, lower and lower right corners of a cell, on screen. */
  const corners = (cell: Hex, z: number) => {
    const { x, y } = toWorld(cell)
    return [
      project([x - (Math.sqrt(3) / 2) * GRID.cell, y - GRID.cell / 2, z]),
      project([x, y - GRID.cell, z]),
      project([x + (Math.sqrt(3) / 2) * GRID.cell, y - GRID.cell / 2, z]),
    ] as const
  }

  /** The name of each lit group, inside the upper left edge of its highest cell. */
  function groupTags() {
    const list: Tag[] = []
    for (const { name, cells, chosen, z, floor: n } of state() ? litGroups(state()!) : []) {
      if (!chosen || hidden.has(n)) continue
      let best: { from: Corner; to: Corner } | undefined
      for (const cell of cells) {
        const { x, y } = toWorld(cell)
        const from = project([x - (Math.sqrt(3) / 2) * GRID.cell, y + GRID.cell / 2, z])
        const to = project([x, y + GRID.cell, z])
        if (from && to && (!best || to.y < best.to.y || (to.y === best.to.y && to.x < best.to.x)))
          best = { from, to }
      }
      if (best) list.push({ text: name, ...best, below: true })
    }
    return list
  }

  /**
   * The name of nodes along the lower left edge of their cell, and the type along the lower right one. The
   * selected ones and the one under the pointer always have both, the others as the state
   * asks. The further away, the shorter: the type is cut to its abbreviation, and then
   * nothing is written.
   */
  function tags() {
    const lit = new Set([...(state()?.selected ?? []), scene.hoveredNode])
    const list: Tag[] = []
    list.push(...groupTags())
    for (const node of state()?.graph.nodes ?? []) {
      const anchor = scene.cells.get(node.id)
      const both = lit.has(node.id)
      const [name, type] = [both || state()?.names, both || state()?.types]
      if (!anchor || (!name && !type) || !scene.shown(node.id)) continue
      const z = scene.centers.get(node.id)?.z ?? 0
      const [left, bottom] = corners(anchor, z)
      const [, lowest, right] = corners({ ...anchor, q: anchor.q + scene.widthOf(node.id) - 1 }, z)
      if (!left || !bottom || !lowest || !right) continue
      list.push(...edgeTags(node, name, type, { left, bottom }, { bottom: lowest, right }))
    }
    hud.tags(list)
  }

  return { names, tags, named: () => named }
}
