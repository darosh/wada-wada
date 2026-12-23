// What the scene draws with and shares between nodes: the shapes, the materials in the colours of
// a theme, and the texts. Made once, and let go of when the theme changes or the scene ends.

import { FlatMaterial, type Material3D } from '@pixi/3d'
import type { Renderer } from 'pixi.js'
import { LabelTextures } from './label-textures.ts'
import { MIX, PICTURE } from './config.ts'
import { driftBit } from './drift-bit.ts'
import {
  bodyOf,
  capsuleOf,
  geometries,
  glow,
  line,
  markShapes,
  materials,
  portShapes,
  shell,
} from './scene-shapes.ts'
import type { Theme } from './theme.ts'

export class Kit {
  theme: Theme
  /** The next build draws with another theme. */
  next?: Theme
  looks: ReturnType<typeof materials>
  readonly text: LabelTextures
  readonly shapes = geometries()
  readonly portShapes = portShapes()
  readonly markShapes = markShapes()
  /** Of the balls, by colour: a theme can give each type its own. */
  readonly #shells = new Map<string, { solid: Material3D; wire: FlatMaterial }>()
  /** The looks of bodies and pictures, by colour. */
  readonly #flats = new Map<string, FlatMaterial>()
  readonly #rims = new Map<string, Material3D>()
  readonly #lines = new Map<string, FlatMaterial>()
  /** Of the waves that drift, solid and as lines, by colour. */
  readonly #drifts = new Map<string, FlatMaterial>()
  readonly #driftLines = new Map<string, FlatMaterial>()
  #phase = 0
  /** Of the veils, by colour. */
  readonly #veils = new Map<string, FlatMaterial>()
  readonly #bodies = new Map<number, ReturnType<typeof bodyOf>>()
  /** The capsules of wide nodes, by half length. */
  readonly #capsules = new Map<number, ReturnType<typeof capsuleOf>>()

  constructor(renderer: Renderer, theme: Theme) {
    this.theme = theme
    this.looks = materials(theme)
    this.text = new LabelTextures(renderer)
  }

  /** The shapes of the body of a node this wide, which many share. */
  bodyShapes(width: number) {
    let found = this.#bodies.get(width)
    if (!found) this.#bodies.set(width, (found = bodyOf(width)))
    return found
  }

  capsule(half: number) {
    let found = this.#capsules.get(half)
    if (!found) this.#capsules.set(half, (found = capsuleOf(half)))
    return found
  }

  shell(color: string) {
    let found = this.#shells.get(color)
    if (!found) {
      found = { solid: shell(color, 0.26), wire: line(color) }
      this.#shells.set(color, found)
    }
    return found
  }

  /** A material for a colour, made once. */
  #look<T>(kept: Map<string, T>, color: string, make: (color: string) => T) {
    let found = kept.get(color)
    if (!found) kept.set(color, (found = make(color)))
    return found
  }

  flat(color: string) {
    return this.#look(this.#flats, color, (c) => new FlatMaterial({ baseColor: c }))
  }

  line(color: string) {
    return this.#look(this.#lines, color, line)
  }

  /** A material for a wave that drifts: it is cut at the edges of the picture. */
  drift(color: string) {
    return this.#look(this.#drifts, color, (c) => this.#drifting(c))
  }

  driftLine(color: string) {
    return this.#look(this.#driftLines, color, (c) => this.#drifting(c))
  }

  #drifting(color: string) {
    const material = new FlatMaterial({ baseColor: color, extraBits: [driftBit] })
    material.data.phase = this.#phase
    material.data.edge = PICTURE.wide
    return material
  }

  /** How far the waves have drifted, 0 to 1: the same for all. */
  setPhase(phase: number) {
    if (phase === this.#phase) return
    this.#phase = phase
    for (const looks of [this.#drifts, this.#driftLines])
      for (const material of looks.values()) material.data.phase = phase
  }

  rim(color: string) {
    return this.#look(this.#rims, color, (c) => glow(c, 0.35))
  }

  veil(color: string) {
    return this.#look(
      this.#veils,
      color,
      (c) => new FlatMaterial({ baseColor: c, alphaMode: 'blend', alpha: MIX.veil }),
    )
  }

  /** Takes the theme that was asked for, if there is one: what was coloured is let go of. */
  adopt() {
    if (!this.next) return
    this.#dropLooks()
    this.theme = this.next
    this.next = undefined
    this.looks = materials(this.theme)
  }

  /** Drops what is coloured. Nothing must be drawn with it any more. */
  #dropLooks() {
    this.text.clear()
    for (const looks of [
      this.#flats,
      this.#rims,
      this.#lines,
      this.#veils,
      this.#drifts,
      this.#driftLines,
    ]) {
      for (const material of looks.values()) material.destroy()
      looks.clear()
    }
    for (const { solid, wire } of this.#shells.values()) {
      solid.destroy()
      wire.destroy()
    }
    this.#shells.clear()
    for (const material of Object.values(this.looks)) material.destroy()
  }

  destroy() {
    this.#dropLooks()
    for (const geometry of Object.values(this.shapes)) geometry.destroy()
    const { veil, cross } = this.markShapes
    for (const geometry of [veil, ...cross]) geometry.destroy(true)
    for (const { solid, wire } of this.#capsules.values()) {
      solid.destroy(true)
      wire.destroy(true)
    }
    for (const shared of [...this.#bodies.values(), ...Object.values(this.portShapes)])
      for (const geometry of Object.values(shared)) geometry.destroy()
  }
}
