// The honeycomb itself: its lines, and the cell that a dragged node will drop into.
import { Container3D, FlatMaterial, Geometry3D, Mesh3D } from '@pixi/3d'
import { GRID } from './config.ts'
import { cellKey, corner, ring, toWorld, type Hex } from './hex.ts'
import { outline } from './group.ts'
import type { Theme } from './theme.ts'

/** The outlines of cells, as pairs of points, each with the height of its floor. */
function outlines(cells: { cell: Hex; z: number }[], size: number) {
  const positions = new Float32Array(cells.length * 6 * 2 * 3)
  let at = 0
  for (const { cell, z } of cells) {
    const { x, y } = toWorld(cell)
    for (let i = 0; i < 6; i++)
      for (const [dx, dy] of [corner(i, size), corner(i + 1, size)]) {
        positions.set([x + dx!, y + dy!, z + GRID.depth], at)
        at += 3
      }
  }
  return positions
}

const lines = (positions: Float32Array) =>
  new Geometry3D({
    positions,
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i),
    topology: 'line-list',
  })

/** One flat cell around the origin. */
const hexagon = (size: number) =>
  new Geometry3D({
    positions: new Float32Array([
      0,
      0,
      GRID.depth,
      ...Array.from({ length: 6 }, (_, i) => [...corner(i, size), GRID.depth]).flat(),
    ]),
    indices: new Uint32Array(
      Array.from({ length: 6 }, (_, i) => [0, i + 1, ((i + 1) % 6) + 1]).flat(),
    ),
  })

export class Floor {
  readonly root = new Container3D()
  #lineMaterial = new FlatMaterial()
  #edgeMaterial = new FlatMaterial()
  #chosenMaterial = new FlatMaterial()
  #fillMaterial = new FlatMaterial({ alphaMode: 'blend', alpha: 0.12 })
  #fill = hexagon(GRID.marker * GRID.cell)
  #edge = lines(outlines([{ cell: { q: 0, r: 0 }, z: 0 }], GRID.marker * GRID.cell))
  /** Of the cells there are now. */
  #grid?: Mesh3D
  #shown = false
  /** The outlines of groups: those of a node that is selected, and the others. */
  #outlines: Mesh3D[] = []
  #outlined = ''
  /** One highlight for each cell of the node that is held. */
  #marker = new Container3D()

  constructor(theme: Theme) {
    this.setTheme(theme)
    this.#marker.visible = false
    this.root.addChild(this.#marker)
  }

  setTheme({ grid, marker, selected }: Theme) {
    this.#lineMaterial.baseColor = grid
    this.#chosenMaterial.baseColor = selected
    this.#edgeMaterial.baseColor = marker
    this.#fillMaterial.baseColor = marker
  }

  /** The cells that are drawn around the cells of nodes. */
  static around(cells: Iterable<Hex>) {
    const all = new Map<string, Hex>()
    for (const cell of cells)
      for (let k = 0; k <= GRID.around; k++)
        for (const near of ring(cell, k)) all.set(cellKey(near), near)
    return all
  }

  /** Draws the cells around these, for each floor with the height of it. */
  cover(floors: Iterable<{ cells: Iterable<Hex>; z: number }>) {
    const all: { cell: Hex; z: number }[] = []
    for (const { cells, z } of floors)
      for (const cell of Floor.around(cells).values()) all.push({ cell, z })
    this.#drop()
    if (!all.length) return
    this.#grid = new Mesh3D({
      geometry: lines(outlines(all, GRID.cell)),
      material: this.#lineMaterial,
    })
    this.#grid.visible = this.#shown
    this.root.addChild(this.#grid)
  }

  /** The lines go, and their geometry with them. */
  #drop() {
    const geometry = this.#grid?.geometry
    this.#grid?.destroy()
    geometry?.destroy(true)
    this.#grid = undefined
  }

  /**
   * Draws a dashed outline around the cells of each group, in the colour of the grid, or
   * in that of the selection when a member is selected.
   */
  group(groups: { cells: Hex[]; chosen: boolean; z: number }[]) {
    const signature = groups
      .map(
        ({ cells, chosen, z }) =>
          `${chosen ? '!' : ''}${z}:${cells.map(cellKey).toSorted().join(' ')}`,
      )
      .join('|')
    if (signature === this.#outlined) return
    this.#outlined = signature
    for (const mesh of this.#outlines) {
      mesh.geometry.destroy(true)
      mesh.destroy()
    }
    this.#outlines = []
    for (const chosen of [false, true]) {
      const positions = new Float32Array(
        groups
          .filter((g) => g.chosen === chosen)
          .flatMap((g) => [...outline(g.cells, g.z + GRID.depth)]),
      )
      if (!positions.length) continue
      const mesh = new Mesh3D({
        geometry: lines(positions),
        material: chosen ? this.#chosenMaterial : this.#lineMaterial,
      })
      this.#outlines.push(mesh)
      this.root.addChild(mesh)
    }
  }

  show(grid: boolean) {
    this.#shown = grid
    if (this.#grid) this.#grid.visible = grid
  }

  /** Highlights cells of a floor at this height, or none. */
  mark(cells?: Hex[], z = 0) {
    this.#marker.visible = cells !== undefined
    this.#marker.position.set(0, 0, z)
    for (const [i, cell] of (cells ?? []).entries()) {
      let one = this.#marker.children[i]
      if (!one) {
        one = new Container3D()
        one.addChild(
          new Mesh3D({ geometry: this.#fill, material: this.#fillMaterial }),
          new Mesh3D({ geometry: this.#edge, material: this.#edgeMaterial }),
        )
        this.#marker.addChild(one)
      }
      one.visible = true
      one.position.set(toWorld(cell).x, toWorld(cell).y, 0)
    }
    for (const one of this.#marker.children.slice(cells?.length ?? 0)) one.visible = false
  }

  destroy() {
    this.#drop()
    this.group([])
    this.root.destroy({ children: true })
    for (const geometry of [this.#fill, this.#edge]) geometry.destroy(true)
    for (const material of [
      this.#lineMaterial,
      this.#chosenMaterial,
      this.#edgeMaterial,
      this.#fillMaterial,
    ])
      material.destroy()
  }
}
