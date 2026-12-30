// The lines of text on the boxes: one picture for each distinct pair of texts, drawn once.
import {
  CanvasTextMetrics,
  Container,
  Rectangle,
  Text,
  TextStyle,
  type Renderer,
  type Texture,
} from 'pixi.js'
import { LABEL, TECH } from '../config.ts'

export class TechText {
  readonly #renderer: Renderer
  readonly #textures = new Map<string, Texture>()

  constructor(renderer: Renderer) {
    this.#renderer = renderer
  }

  get size() {
    return this.#textures.size
  }

  /** A line `rows` wide with a text at each end, the right one given its room first. */
  line(left: string, right: string, fill: string, rows: number) {
    const key = `${rows}\n${fill}\n${left}\n${right}`
    let texture = this.#textures.get(key)
    if (texture) return { key, texture }
    const width = rows * TECH.pixels
    const style = new TextStyle({
      fontFamily: LABEL.fontFamily,
      fontSize: TECH.pixels * TECH.font,
      fontWeight: LABEL.fontWeight,
      fill,
    })
    const inset = TECH.pad * TECH.pixels
    const measure = (text: string) => CanvasTextMetrics.measureText(text, style).width
    // the right text first, then what is left of the line is for the left one
    const room = width - 2 * inset
    const fitted = (text: string, most: number) => {
      let n = text.length
      let shown = text
      while (n > 1 && measure(shown) > most) shown = `${text.slice(0, --n).trimEnd()}…`
      return measure(shown) > most ? '' : shown
    }
    const rightText = fitted(right, room * 0.6)
    const leftText = fitted(left, room - (rightText ? measure(rightText) + inset : 0))
    const tag = new Container()
    for (const [text, at, anchor] of [
      [leftText, inset, 0],
      [rightText, width - inset, 1],
    ] as const) {
      if (!text) continue
      const letters = new Text({ text, style })
      letters.anchor.set(anchor, 0.5)
      letters.position.set(at, TECH.pixels / 2)
      tag.addChild(letters)
    }
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, width, TECH.pixels),
      antialias: true,
      resolution: 2,
      textureSourceOptions: {
        autoGenerateMipmaps: true,
        scaleMode: 'linear',
        mipmapFilter: 'linear',
      },
    })
    tag.destroy({ children: true })
    this.#textures.set(key, texture)
    return { key, texture }
  }

  /** Lets go of the pictures that are not in use, once there are many. */
  prune(inUse: ReadonlySet<string>) {
    if (this.#textures.size <= TECH.textures) return
    for (const [key, texture] of this.#textures)
      if (!inUse.has(key)) {
        texture.destroy(true)
        this.#textures.delete(key)
      }
  }

  clear() {
    for (const texture of this.#textures.values()) texture.destroy(true)
    this.#textures.clear()
  }
}
