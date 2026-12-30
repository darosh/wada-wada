// What the view answers of the cells: which fit a node, and where new nodes go.
import type { NodeCell } from '@wada-wada/graph'
import { cellKey, type Hex } from './hex.ts'
import { cellsOf, nearestShift, widthOf } from './footprint.ts'
import type { Scene } from './scene.ts'

type Written = (
  id: string,
  cell: Hex,
  floor?: number,
) => [number, number] | [number, number, number]

export function cellQueries(
  scene: Scene,
  /** The cell last clicked. */
  pointed: () => Hex | undefined,
  written: Written,
  currentFloor: () => number,
) {
  const takenBy = (node?: string) => new Set(scene.covered(node).map(cellKey))
  return {
    /** Where nodes go when they move `by` floors: to the same cells, or else the nearest that fit them all. */
    lifted(ids: readonly string[], by: number) {
      const floors = new Map(ids.map((id) => [id, scene.floorOf(id) + by]))
      // seen from above nodes do not overlap, whatever the floor; the nodes that move leave their cells
      const taken = takenBy()
      for (const id of ids)
        for (const h of cellsOf(scene.cells.get(id)!, scene.widthOf(id))) taken.delete(cellKey(h))
      const shift = nearestShift(
        ids.map((id) => ({ anchor: scene.cells.get(id)!, width: scene.widthOf(id), taken })),
        { q: 0, r: 0 },
        new Set(),
      )
      const cells = new Map(
        ids.map((id) => {
          const { q, r } = scene.cells.get(id)!
          return [id, { q: q + shift.q, r: r + shift.r }] as const
        }),
      )
      return { cells, floors }
    },
    /** Cells for new nodes that keep their places to each other: the block goes near the cell last clicked, on free cells. */
    freeCells(relative: Record<string, NodeCell>) {
      const taken = takenBy()
      const start = pointed() ?? { q: 0, r: 0 }
      const members = Object.values(relative).map(([q, r]) => ({ anchor: { q, r }, width: 1 }))
      // next to the cell that was clicked
      const by = nearestShift(members, { q: start.q + 1, r: start.r }, taken)
      return Object.fromEntries(
        Object.entries(relative).map(([id, [q, r]]) => [
          id,
          written('', { q: q + by.q, r: r + by.r }, currentFloor()),
        ]),
      )
    },
    /** Whether a node, or one of a type that is to be added, can have the cell. */
    fits(cell: NodeCell, who: { node: string } | { type: string }) {
      const node = 'node' in who ? who.node : undefined
      const taken = takenBy(node)
      const width = 'node' in who ? scene.widthOf(who.node) : widthOf(who.type)
      return cellsOf({ q: cell[0], r: cell[1] }, width).every((h) => !taken.has(cellKey(h)))
    },
    /** The cell for a new node of this type: the first free one to the right of the cell last clicked. */
    freeCell(type: string, onFloor?: number) {
      const width = widthOf(type)
      const taken = takenBy()
      const free = (at: Hex) => cellsOf(at, width).every((h) => !taken.has(cellKey(h)))
      const start = pointed() ?? { q: 0, r: 0 }
      for (let q = start.q; ; q++)
        if (free({ q, r: start.r }))
          return written('', { q, r: start.r }, onFloor ?? currentFloor())
    },
  }
}
