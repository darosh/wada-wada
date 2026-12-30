// One box: a rectangle with the name and type in its header and a line for each param.
import { Box, Container3D, FlatMaterial, Geometry3D, Mesh3D, Sprite3D, Vector3 } from '@pixi/3d'
import { Texture } from 'pixi.js'
import { NODE, TECH } from '../config.ts'
import type { Placed } from './layout.ts'
import { headerY, rowY, type BoxSize } from './size.ts'
import type { TechText } from './text.ts'

/** The outline and the fill of a box this size, in the world, around its middle. */
const shapes = new Map<string, { outline: Geometry3D; fill: Geometry3D }>()

function shapeOf(width: number, height: number) {
  const key = `${width}x${height}`
  let found = shapes.get(key)
  if (!found) {
    const [w, h] = [(width * TECH.row) / 2, (height * TECH.row) / 2]
    const corners = [-w, -h, 0, w, -h, 0, w, h, 0, -w, h, 0]
    found = {
      outline: new Geometry3D({
        positions: new Float32Array(corners),
        indices: new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0]),
        topology: 'line-list',
      }),
      fill: new Geometry3D({
        positions: new Float32Array(corners),
        indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
      }),
    }
    shapes.set(key, found)
  }
  return found
}

export interface Look {
  /** The colours: outline, fill and letters. */
  line: string
  fill: string
  text: string
}

export class TechBox {
  readonly group = new Container3D()
  /** What a press and the pointer find. */
  readonly hit = new Container3D({ eventMode: 'static' })
  readonly rows: { sprite: Sprite3D; name: string; key?: string }[] = []
  readonly #outline: Mesh3D
  readonly #fill: Mesh3D
  readonly #rule?: Mesh3D
  readonly #header: Sprite3D
  #headerKey?: string
  readonly #text: TechText
  readonly #size: BoxSize
  readonly #texts: { name: string; type: string }
  #ink = ''
  /** The text of each value. */
  readonly #values: string[] = []

  constructor(
    text: TechText,
    placed: Placed,
    size: BoxSize,
    texts: { name: string; type: string },
    look: Look,
  ) {
    this.#text = text
    this.#size = size
    this.#texts = texts
    const { outline, fill } = shapeOf(size.width, size.height)
    const half = [(size.width * TECH.row) / 2, (size.height * TECH.row) / 2] as const
    this.hit.hitVolume = new Box(
      new Vector3(-half[0], -half[1], -NODE.depth),
      new Vector3(half[0], half[1], NODE.depth),
    )
    this.#fill = new Mesh3D({
      geometry: fill,
      material: new FlatMaterial({ baseColor: look.fill }),
    })
    this.#outline = new Mesh3D({
      geometry: outline,
      material: new FlatMaterial({ baseColor: look.line }),
    })
    this.#outline.position.z = NODE.above
    const line = (y: number) =>
      new Sprite3D({
        texture: Texture.EMPTY,
        position: { x: 0, y: (half[1] / TECH.row - y) * TECH.row, z: 2 * NODE.above },
        alphaMode: 'blend',
        billboardMode: 'none',
      })
    this.#header = line(headerY)
    // a tip or an info has lines of text where the others have params, named by nothing
    const names = size.text ? Array.from({ length: size.text }, () => '') : size.rows
    this.rows = names.map((name, i) => ({ sprite: line(rowY(i)), name }))
    // a line across the middle of the row between the header and the params
    const across = (TECH.pad + TECH.header + TECH.separator / 2) * TECH.row
    this.#rule = names.length
      ? new Mesh3D({
          geometry: new Geometry3D({
            positions: new Float32Array([
              (TECH.pad - size.width / 2) * TECH.row,
              half[1] - across,
              0,
              (size.width / 2 - TECH.pad) * TECH.row,
              half[1] - across,
              0,
            ]),
            indices: new Uint16Array([0, 1]),
            topology: 'line-list',
          }),
          material: new FlatMaterial({ baseColor: look.line }),
        })
      : undefined
    if (this.#rule) this.#rule.position.z = NODE.above
    this.group.addChild(
      this.hit,
      this.#fill,
      this.#outline,
      this.#header,
      ...(this.#rule ? [this.#rule] : []),
      ...this.rows.map((r) => r.sprite),
    )
    this.group.position.set(
      (placed.x + size.width / 2) * TECH.row,
      -(placed.y + size.height / 2) * TECH.row,
      0,
    )
    this.paint(look)
  }

  /** Draws the letters in a colour, and the header again. */
  paint(look: Look) {
    this.#fill.material = new FlatMaterial({ baseColor: look.fill })
    this.setLine(look.line)
    this.#ink = look.text
    const { key, texture } = this.#text.line(
      this.#texts.name,
      this.#texts.type,
      look.text,
      this.#size.width,
    )
    this.#fit(this.#header, texture)
    this.#headerKey = key
    for (const [i, row] of this.rows.entries()) {
      row.key = undefined
      this.setRow(i, this.#values[i] ?? '', look.text)
    }
  }

  /** Puts a picture on a sprite, and sizes it after: a size is kept in picture sizes. */
  #fit(sprite: Sprite3D, texture: Texture) {
    sprite.texture = texture
    sprite.width = this.#size.width * TECH.row
    sprite.height = TECH.row
  }

  setLine(color: string) {
    this.#outline.material = new FlatMaterial({ baseColor: color })
    if (this.#rule) this.#rule.material = new FlatMaterial({ baseColor: color })
  }

  /** Writes the value of one row, and says whether it is other than it was. */
  setRow(index: number, value: string, fill = this.#ink) {
    const row = this.rows[index]
    if (!row) return false
    this.#values[index] = value
    // a line of text is all on the left
    const { key, texture } = this.#size.text
      ? this.#text.line(value, '', fill, this.#size.width)
      : this.#text.line(row.name, value, fill, this.#size.width)
    if (key === row.key) return false
    this.#fit(row.sprite, texture)
    row.key = key
    return true
  }

  /** Whether the box has lines of text, which no param is written on. */
  get texty() {
    return this.#size.text > 0
  }

  /** Writes the lines of a text, and says whether any is other than it was. */
  setText(lines: readonly string[], fill = this.#ink) {
    let changed = false
    for (let i = 0; i < this.rows.length; i++)
      changed = this.setRow(i, lines[i] ?? '', fill) || changed
    return changed
  }

  /** Where a point of the box is in the world: in rows from its top left, y down. */
  at(x: number, y: number): [number, number, number] {
    const { position } = this.group
    return [
      position.x + (x - this.#size.width / 2) * TECH.row,
      position.y + (this.#size.height / 2 - y) * TECH.row,
      position.z,
    ]
  }

  /** The four corners of the line of a param in the world, going round. */
  rowCorners(index: number): [number, number, number][] {
    const [top, bottom] = [rowY(index) - 0.5, rowY(index) + 0.5]
    return [
      this.at(0, bottom),
      this.at(this.#size.width, bottom),
      this.at(this.#size.width, top),
      this.at(0, top),
    ]
  }

  /** The four corners in the world, going round. */
  corners(): [number, number, number][] {
    const { x, y, z } = this.group.position
    const [w, h] = [(this.#size.width * TECH.row) / 2, (this.#size.height * TECH.row) / 2]
    return [
      [x - w, y - h, z],
      [x + w, y - h, z],
      [x + w, y + h, z],
      [x - w, y + h, z],
    ]
  }

  keys() {
    return [this.#headerKey, ...this.rows.map((r) => r.key)]
  }

  destroy() {
    this.group.destroy({ children: true })
  }
}
