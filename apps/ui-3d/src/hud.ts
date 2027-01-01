// 2D over the 3D view.
import {
  CanvasTextMetrics,
  Container,
  Graphics,
  Rectangle,
  Text,
  TextStyle,
  type FederatedPointerEvent,
} from 'pixi.js'
import type { Annotation } from './annotate.ts'
import { HUD, LEGEND, TAG } from './config.ts'
import { fitText } from './fit.ts'
import { hudLines, type ViewState } from './hud-text.ts'
import type { Theme } from './theme.ts'

type Point = { x: number; y: number }

export function createHud(
  first: Theme,
  on: {
    /** A button went down on the name of a value, and came up again, anywhere. */
    press(param: string, event: FederatedPointerEvent): void
    release(event: FederatedPointerEvent): void
  },
) {
  const text = new Text({
    text: '',
    style: {
      fontFamily: HUD.fontFamily,
      fontSize: HUD.font,
      lineHeight: HUD.line,
    },
  })
  // in the bottom left corner: `layout` keeps it there
  text.anchor.set(0, 1)
  text.eventMode = 'none'
  text.alpha = HUD.alpha
  // the names of values around a node, of the same size however far the node is
  const notes = new Container({ eventMode: 'passive' })
  const lines = new Graphics()
  notes.addChild(lines)
  const labels: Text[] = []
  /** Where each name can be taken: its text and its level line. */
  const entries: Container[] = []
  let shownEntries: { param: string; area: Rectangle }[] = []
  const entry = () => {
    const made = new Container({ eventMode: 'static' })
    const index = entries.length
    made.on('pointerdown', (event) => {
      event.stopPropagation()
      const found = shownEntries[index]
      if (found && event.button === 0) on.press(found.param, event)
    })
    made.on('pointerup', (event) => on.release(event))
    made.on('pointerupoutside', (event) => on.release(event))
    entries.push(made)
    notes.addChild(made)
    return made
  }
  /** Names along the edges of cells, cut short with an ellipsis where the edge ends. */
  const tagged: { box: Container; text: Text }[] = []
  const tagFor = (i: number) => {
    if (tagged[i]) return tagged[i]!
    const box = new Container({ eventMode: 'none' })
    const text = new Text({
      text: '',
      style: {
        fontFamily: TAG.fontFamily,
        letterSpacing: TAG.letterSpacing,
        fontSize: TAG.font,
        fill: color,
        lineHeight: TAG.font + 2,
      },
    })
    box.addChild(text)
    notes.addChild(box)
    return (tagged[i] = { box, text })
  }
  /** The line from the ring of the selected node to the scopes. */
  const tie = new Graphics()
  let tied = ''
  notes.addChild(tie)
  /** The cable that is being drawn. */
  const wires = new Graphics()
  let cableDrawn = ''
  notes.addChild(wires)
  let color = first.text
  let offColor = first.offText
  let drawn = ''
  let hovered: string | undefined
  let last: Annotation[] = []
  let shown: ViewState | undefined
  let rate: number | undefined
  const write = () => {
    if (shown) text.text = hudLines(shown, rate).join('\n')
  }
  const label = () => {
    const made = new Text({
      text: '',
      style: {
        fontFamily: LEGEND.fontFamily,
        letterSpacing: LEGEND.letterSpacing,
        fontSize: LEGEND.font,
        fill: color,
      },
    })
    labels.push(made)
    notes.addChild(made)
    return made
  }
  return {
    text,
    notes,
    setTheme(theme: Theme) {
      text.style.fill = color = theme.text
      offColor = theme.offText
      drawn = ''
      for (const one of tagged) one.text.style.fill = color
    },
    /** Names the dots of a node, or nothing. Cheap when nothing moved. */
    annotate(list: Annotation[]) {
      last = list
      const key = JSON.stringify([list, hovered])
      if (key === drawn) return
      drawn = key
      lines.clear()
      shownEntries = list.map(({ param, elbow, end }) => ({
        param,
        area: new Rectangle(
          Math.min(elbow.x, end.x),
          end.y - LEGEND.apart + 2,
          Math.abs(end.x - elbow.x),
          LEGEND.apart,
        ),
      }))
      for (const [i, { area }] of shownEntries.entries()) {
        const one = entries[i] ?? entry()
        one.visible = true
        one.hitArea = area
      }
      for (const one of entries.slice(list.length)) one.visible = false
      for (const [i, { param, text: name, from, elbow, end, align, disabled }] of list.entries()) {
        const solid = { color }
        // `Graphics.fill`, and not that of an array
        // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type
        lines.circle(from.x, from.y, LEGEND.dot).fill(solid)
        lines.moveTo(from.x, from.y).lineTo(elbow.x, elbow.y).lineTo(end.x, end.y)
        const lit = param === hovered
        lines.stroke({ color, width: lit ? 2 : 1, alpha: lit ? 1 : 0.7 })
        const one = labels[i] ?? label()
        one.visible = true
        if (one.text !== name) one.text = name
        const fill = disabled ? offColor : color
        if (one.style.fill !== fill) one.style.fill = fill
        one.anchor.set(align === 'left' ? 0 : 1, 1)
        one.position.set(end.x, end.y - 1)
      }
      for (const one of labels.slice(list.length)) one.visible = false
    },
    /** The line to the scopes is not in a picture that is recorded: the scopes are not. */
    untie(hidden: boolean) {
      tie.visible = !hidden
    },
    /** Ties a dot on the ring of a node to a place, or no line. */
    tether(line?: { from: Point; to: Point }) {
      const key = JSON.stringify([line, color])
      if (key === tied) return
      tied = key
      tie.clear()
      if (!line) return
      // `Graphics.fill`, and not that of an array
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type
      tie.circle(line.from.x, line.from.y, LEGEND.dot).fill({ color })
      // and the other end, on the border of the scopes
      // `Graphics.fill`, and not that of an array
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type
      tie.circle(line.to.x, line.to.y, LEGEND.dot).fill({ color })
      tie.moveTo(line.from.x, line.from.y).lineTo(line.to.x, line.to.y)
      tie.stroke({ color, width: 1, alpha: 0.7 })
    },
    /** Draws a cable from a place to another, or none. */
    cable(cable?: { from: Point; to: Point }) {
      const key = JSON.stringify([cable, color])
      if (key === cableDrawn) return
      cableDrawn = key
      wires.clear()
      if (!cable) return
      wires.moveTo(cable.from.x, cable.from.y).lineTo(cable.to.x, cable.to.y)
      wires.stroke({ color, width: 3, alpha: 0.9 })
      // `Graphics.fill`, and not that of an array
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type
      wires.circle(cable.to.x, cable.to.y, 5).fill({ color })
    },
    /**
     * Writes `text` along the line from `from` to `to`, above it or `below` it, and cut off
     * with an ellipsis at `to`, or at the start with `trim: 'start'`.
     */
    tags(list: { text: string; from: Point; to: Point; trim?: 'start'; below?: boolean }[]) {
      for (const [i, { text, from, to, trim, below }] of list.entries()) {
        const one = tagFor(i)
        const [a, b] = from.x <= to.x ? [from, to] : [to, from]
        // 2 ems short of the end of the edge, so that the text stays clear of what is there
        const length = Math.max(0, Math.round(Math.hypot(b.x - a.x, b.y - a.y) - 2 * TAG.font))
        one.box.visible = true
        one.box.position.set(a.x, a.y)
        one.box.rotation = Math.atan2(b.y - a.y, b.x - a.x)
        one.text.anchor.set(0, below ? 0 : 1)
        one.text.position.set(0, below ? TAG.lift : -TAG.lift)
        if (one.text.style.fill !== color) one.text.style.fill = color
        const shown = fitText(
          text,
          length,
          (t) => CanvasTextMetrics.measureText(t, one.text.style as TextStyle).width,
          trim === 'start',
        )
        if (one.text.text !== shown) one.text.text = shown
      }
      for (const one of tagged.slice(list.length)) one.box.visible = false
    },
    /** Lights up the name of a value, or none. */
    hover(param?: string) {
      if (param === hovered) return
      hovered = param
      this.annotate(last)
    },
    /** The value whose name is at a place of the screen. */
    entryAt: ({ x, y }: { x: number; y: number }) =>
      shownEntries.find((e) => e.area.contains(x, y))?.param,
    /** The middle of where the name of a value can be taken. */
    locate(param: string) {
      const area = shownEntries.find((e) => e.param === param)?.area
      return area && { x: area.x + area.width / 2, y: area.y + area.height / 2 }
    },
    update(state: ViewState) {
      shown = state
      write()
    },
    /** The corner, for a view this high, with this much of its left covered. */
    layout(height: number, inset = 0) {
      text.position.set(inset + HUD.x, height - HUD.y)
    },
    /** Frames per second. A text change is re-rasterized, so not for every frame. */
    fps(value: number) {
      rate = value
      write()
    },
  }
}
