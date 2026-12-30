// The pictures of the texts of nodes: the name on a disc and the text of a tip, drawn once for each.

import {
  CanvasTextMetrics,
  Container,
  Rectangle,
  Text,
  TextStyle,
  type Renderer,
  type Texture,
} from 'pixi.js'
import { LABEL, SLIDER, TIP } from './config.ts'
import { lettering, TIP_PIXELS } from './nodes/tip.ts'

export class LabelTextures {
  readonly #renderer: Renderer
  readonly #textures = new Map<string, Texture>()

  constructor(renderer: Renderer) {
    this.#renderer = renderer
  }

  /** The letters of a name, drawn once for each. */
  label(text: string, fill: string) {
    const key = `${text} ${fill}`
    let texture = this.#textures.get(key)
    if (texture) return texture
    const tag = new Container()
    const letters = new Text({
      text,
      style: {
        fontFamily: LABEL.fontFamily,
        letterSpacing: LABEL.letterSpacing,
        fontSize: text.length > 4 ? LABEL.longFont : LABEL.font,
        fontWeight: LABEL.fontWeight,
        fill,
      },
    })
    // too wide for the disc: smaller letters, and then fewer of them with an ellipsis
    while (letters.width > LABEL.width && Number(letters.style.fontSize) > LABEL.minFont)
      letters.style.fontSize = Math.max(LABEL.minFont, Number(letters.style.fontSize) - 2)
    for (let n = text.length; letters.width > LABEL.width && n > 1;) {
      letters.text = `${text.slice(0, --n).trimEnd()}…`
    }
    letters.anchor.set(0.5)
    letters.position.set(LABEL.texture / 2, LABEL.texture / 2)
    tag.addChild(letters)
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, LABEL.texture, LABEL.texture),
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
    return texture
  }

  /** A number on a slider: of one size, however long it is, which is a few characters. */
  figure(text: string, fill: string) {
    const key = `figure ${text} ${fill}`
    let texture = this.#textures.get(key)
    if (texture) return texture
    const tag = new Container()
    const letters = new Text({
      text,
      style: {
        fontFamily: SLIDER.fontFamily,
        fontSize: SLIDER.font,
        fontWeight: SLIDER.fontWeight,
        fill,
      },
    })
    letters.anchor.set(0.5, 0.336)
    letters.position.set(SLIDER.texture / 2, SLIDER.texture / 2)
    tag.addChild(letters)
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, SLIDER.texture, SLIDER.texture),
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
    return texture
  }

  /** The text of a tip, in the rectangle between two sides of its cell, drawn once for each. */
  said(text: string, fill: string) {
    const key = `tip\n${fill}\n${text}`
    let texture = this.#textures.get(key)
    if (texture) return { key, texture }
    const style = (fontSize: number) => ({
      fontFamily: LABEL.fontFamily,
      fontWeight: '500' as const,
      fontSize,
      fill,
    })
    const { size, lines } = lettering(
      text,
      (line, fontSize) => CanvasTextMetrics.measureText(line, new TextStyle(style(fontSize))).width,
    )
    const tag = new Container()
    const letters = new Text({
      text: lines.join('\n'),
      style: { ...style(size), align: 'center', lineHeight: size * TIP.leading },
    })
    letters.anchor.set(0.5)
    letters.position.set(TIP_PIXELS.width / 2, TIP_PIXELS.height / 2)
    tag.addChild(letters)
    texture = this.#renderer.generateTexture({
      target: tag,
      frame: new Rectangle(0, 0, TIP_PIXELS.width, TIP_PIXELS.height),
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

  /** Lets go of the textures of tips that no node has now: `wanted` are the keys that are kept. */
  keepTips(wanted: ReadonlySet<string | undefined>) {
    for (const [key, texture] of this.#textures)
      if (key.startsWith('tip\n') && !wanted.has(key)) {
        texture.destroy(true)
        this.#textures.delete(key)
      }
  }

  /** Drops all of them. Nothing must be drawn with them any more. */
  clear() {
    for (const texture of this.#textures.values()) texture.destroy(true)
    this.#textures.clear()
  }
}
