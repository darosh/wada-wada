// The only place with colours.
import { twlchHue } from '@darosh/twlch'
import { categoryOf, type CategoryName } from './category.ts'

/** What a category colours: the parts of a node that its type shows. */
export interface Palette {
  /** The rim of the circle, and its outline. */
  ring: string
  /** The ball behind the circle. */
  ball: string
  /** What can be edited inside the circle: arcs, hands, sand. */
  control: string
  /** In place of `control` for what cannot be edited, and for what is under the pointer. */
  off: string
  /** The track of a control, the axes and the marks that are not in use. */
  track: string
  /** The picture, and the letters in it. */
  text: string
  /** In place of `text` for what cannot be edited. */
  offText: string
  /** The disc behind the picture. */
  cap: string
  /** The short name, on a node that has no picture. */
  name: string
}

/** `misc` is the fallback of every category that is not given. */
export type Categories = { misc: Palette } & Partial<Record<CategoryName, Palette>>

export type ThemeName = 'neon' | 'candy' | 'matrix' | 'honey' | 'therapy' | 'bw'
export const themeNames: readonly ThemeName[] = [
  'neon',
  'candy',
  'matrix',
  'honey',
  'therapy',
  'bw',
]

/** Colours are hex strings. */
export interface Theme {
  background: string
  grid: string
  /** The cell that a dragged node will drop into. */
  marker: string
  shell: string
  selected: string
  port: string
  /** Letters, of the corner and of the nodes. */
  text: string
  cursor?: string
  /** The disc behind the name of a node. */
  label: string
  /** Light from above and from below. */
  sky: string
  ground: string
  /** Of every kind: their shapes tell them apart. */
  link: string
  /** The parts of code, in the editor over the view. */
  code: Record<'comment' | 'keyword' | 'string' | 'number' | 'type' | 'punctuation', string>
  /** The colours of nested brackets in the editor, round again after the last. */
  brackets: readonly [string, string, string]
  /** The colours of a category: only `misc` is always there. */
  categories: Categories
  /** The colours of the category of a type, `misc` where the theme has none for it. */
  palette: (type: string) => Palette
  offText: string
  /** A note that something is not as it should be. */
  warn: string
  /** An error of the code. */
  error: string
}

/** The scales that were made: building one makes every shade of it. */
const scales = new Map<string, Scale>()

interface Scale {
  /** A shade, 0 white to 1000 black, as hex. */
  shade: (shade: number) => string
}

/** The scale of a hue on the wheel. `delta` adds or takes chroma. Made once for each. */
const scale = (hue: number, delta = 0, contrast = 0): Scale => {
  const key = `${hue}/${delta}/${contrast}`
  let found = scales.get(key)
  if (!found) {
    // twlch makes all the shades at once, so ask it once, and not for white and black
    const made = twlchHue(hue, { delta, contrast, epicycles: true })
    found = {
      shade: (shade) =>
        shade <= 0 ? '#ffffff' : shade >= 1000 ? '#000000' : made.shade(shade).hex,
    }
    scales.set(key, found)
  }
  return found
}

const color = (hue: number, shade: number, delta = 0) => scale(hue, delta).shade(shade)

/** The category colours, with the lookup by type. */
function palettes(categories: Categories) {
  return {
    categories,
    palette: (type: string) => categories[categoryOf(type)] ?? categories.misc,
  }
}

const BASE = 265

const C1 = 340
const C2 = 230
const C3 = 285
const C4 = 265
const C5 = 340

const MATRIX = 147

const HONEY1 = 89
const HONEY2 = 77

const BLUE = 240
const RED = 10

const TH1 = 5.5
const TH2 = 25

function neon(): Theme {
  const vivid = scale(BASE, 2)
  const muted = scale(BASE, -0.6)
  const dark = scale(BASE, -0.5)

  const blue = { vivid: scale(BLUE, 0.2), dull: scale(BLUE, -0.7) }
  const red = { vivid: scale(RED, 0.2), dull: scale(RED, -0.7) }

  return {
    background: muted.shade(975),
    grid: muted.shade(850),
    marker: vivid.shade(400),
    shell: vivid.shade(400),
    selected: muted.shade(0),
    port: muted.shade(200),
    text: muted.shade(300),
    cursor: '#ffffff',
    label: color(BASE, 950, -0.5),
    sky: '#cccccc',
    ground: muted.shade(800),
    link: vivid.shade(300),
    code: {
      comment: color(BASE, 700, -0.8),
      keyword: color(BLUE, 400, -0.1),
      string: color(BLUE, 300),
      number: color(RED, 300),
      type: color(BLUE, 300),
      punctuation: color(BASE, -0.6),
    },
    brackets: [color(BASE, 300), color(BASE, 300), color(BASE, 300)],
    offText: muted.shade(500),
    warn: color(BLUE, 300),
    error: color(RED, 300),
    ...palettes({
      misc: {
        ring: blue.vivid.shade(400),
        ball: blue.vivid.shade(400),
        control: blue.vivid.shade(400),
        off: blue.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: dark.shade(950),
      },
      destination: {
        ring: red.vivid.shade(400),
        ball: red.vivid.shade(400),
        control: red.vivid.shade(400),
        off: red.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: dark.shade(950),
      },
    }),
  }
}

function candy(): Theme {
  const vivid = scale(C5, -0.25)
  const muted = scale(BASE, -0.8)
  const source = { vivid: scale(C3, 0.2), dull: scale(C3, -0.2) }
  const effect = { vivid: scale(C4, 0.2), dull: scale(C4, -0.2) }
  const instrument = { vivid: scale(C2, 0.2), dull: scale(C2, -0.2) }
  const misc = { vivid: scale(C5, 0.2), dull: scale(C5, -0.2) }
  const destination = { vivid: scale(C1, 0.2), dull: scale(C1, -0.2) }

  return {
    background: muted.shade(975),
    grid: muted.shade(850),
    marker: vivid.shade(400),
    shell: vivid.shade(400),
    selected: vivid.shade(0),
    port: muted.shade(200),
    text: muted.shade(100),
    label: color(BASE, 950, -0.5),
    sky: '#cccccc',
    ground: muted.shade(800),
    link: vivid.shade(300),
    code: {
      comment: color(BASE, 500, -0.75),
      keyword: color(C1, 400),
      string: color(C3, 300),
      number: color(C2, 300),
      type: color(C3, 300),
      punctuation: color(BASE, 300),
    },
    brackets: [color(C5, 400), color(C5, 400), color(C5, 400)],
    offText: muted.shade(500),
    warn: color(C1, 300),
    error: color(C1, 300),
    ...palettes({
      source: {
        ring: source.vivid.shade(400),
        ball: source.vivid.shade(400),
        control: source.vivid.shade(400),
        off: source.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: source.dull.shade(960),
      },
      effect: {
        ring: effect.vivid.shade(400),
        ball: effect.vivid.shade(400),
        control: effect.vivid.shade(400),
        off: effect.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: effect.dull.shade(960),
      },
      instrument: {
        ring: instrument.vivid.shade(400),
        ball: instrument.vivid.shade(400),
        control: instrument.vivid.shade(400),
        off: instrument.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: instrument.dull.shade(960),
      },
      misc: {
        ring: misc.vivid.shade(400),
        ball: misc.vivid.shade(400),
        control: misc.vivid.shade(400),
        off: misc.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: misc.dull.shade(960),
      },
      destination: {
        ring: destination.vivid.shade(400),
        ball: destination.vivid.shade(400),
        control: destination.vivid.shade(400),
        off: destination.dull.shade(600),
        track: muted.shade(850),
        text: muted.shade(100),
        name: muted.shade(100),
        offText: muted.shade(500),
        cap: destination.dull.shade(960),
      },
    }),
  }
}

function single(c1: number, c2: number, d = 0): Theme {
  const bright = scale(c1, d || 0.1)
  const dull = scale(c2, d || -0.7)

  return {
    background: bright.shade(980),
    grid: bright.shade(925),
    marker: bright.shade(500),
    shell: bright.shade(500),
    selected: bright.shade(50),
    port: bright.shade(300),
    text: bright.shade(200),
    label: bright.shade(975),
    sky: bright.shade(800),
    ground: bright.shade(800),
    link: bright.shade(300),
    code: {
      comment: color(c2, 550, d || -0.7),
      keyword: bright.shade(50),
      string: bright.shade(400),
      number: bright.shade(300),
      type: bright.shade(500),
      punctuation: bright.shade(400),
    },
    brackets: [bright.shade(300), bright.shade(400), bright.shade(200)],
    offText: color(c1, 550, d || -0.7),
    warn: color(c1, 300, d || 0.2),
    error: color(c1, 300, d || 0.2),
    ...palettes({
      misc: {
        ring: bright.shade(200),
        ball: bright.shade(200),
        control: bright.shade(500),
        off: dull.shade(700),
        track: bright.shade(950),
        text: bright.shade(200),
        name: bright.shade(200),
        offText: dull.shade(550),
        cap: dull.shade(975),
      },
    }),
  }
}

function matrix() {
  return single(MATRIX, MATRIX)
}

function honey() {
  return single(HONEY1, HONEY2)
}

function therapy() {
  return single(TH1, TH2)
}

function bw() {
  return single(BASE, BASE, -1)
}

const makers = { neon, candy, matrix, honey, therapy, bw }

export const themeOf = (name: ThemeName): Theme => makers[name]()
