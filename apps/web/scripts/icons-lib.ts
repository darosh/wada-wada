// The icons of the node types: their pictures in the 3D view, as SVG, in the black and white theme.
import { NODE } from '../../ui-3d/src/config.ts'
import { centerOf, widthOf } from '../../ui-3d/src/footprint.ts'
import { labelOf } from '../../ui-3d/src/labels.ts'
import { TIP_BOX } from '../../ui-3d/src/nodes/tip.ts'
import { iconOf } from '../../ui-3d/src/nodes/icons.ts'
import { composite, MEMBERS } from '../../ui-3d/src/nodes/composite.ts'
import { kinds } from '../../ui-3d/src/nodes/index.ts'
import type { NodeKind } from '../../ui-3d/src/nodes/kind.ts'
import { jig, wam } from '../../ui-3d/src/nodes/wam.ts'
import { worklet } from '../../ui-3d/src/nodes/worklet.ts'
import { svgOf, LETTERS } from '../../ui-3d/src/svg.ts'
import { themeOf } from '../../ui-3d/src/theme.ts'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import opentype from 'opentype.js'
import * as config from './icons.config.ts'

/** Nodes that are only their text, in a dashed outline: a tip and an info. */
export const TEXTS = ['Tip', 'Info']

/** Types that have no node kind: the picture of the view if it has one, else its short name. */
export const NAMED = ['ScriptProcessorNode']

/**
 * The types with icons that are not in `kinds`: what a class of the code can be, each with
 * its own icon, though some look the same for now, and the instrument.
 */
const extra: Record<string, NodeKind> = {
  Wam: wam,
  // the view takes a jig for a module, as it has the methods of one: a sun, until it has a look of its own
  Jig: jig,
  Composite: composite,
  // the sign that the view shows until a buffer is loaded, in place of the peaks of one
  AudioBufferSourceNode: {
    ...kinds.AudioBufferSourceNode!,
    shapes: (_, { theme }) => iconOf('AudioBufferSourceNode', theme) ?? [],
  },
  Instrument: { ...worklet, shapes: (_, { theme }) => iconOf('Instrument', theme) ?? [] },
}

const named: Record<string, NodeKind> = {
  ...Object.fromEntries(Object.entries(kinds).filter(([type]) => !TEXTS.includes(type))),
  ...extra,
}

/** How many nodes the hub of a composite is made of. */
const MEMBER_COUNT = 3

/** From the middle to the end of a node of this type, in discs: 1 for a disc. */
const reachOf = (type: string) => {
  const width = widthOf(type)
  return width > 1 ? (centerOf({ q: 0, r: 0 }, width).x + NODE.radius) / NODE.radius : 1
}

/** The type of every icon, in order. */
export const typesOf = () => [...Object.keys(named), ...NAMED, ...TEXTS]

/** The font of the view's labels, Noto Sans, from which letters are made into curves. */
const font = (() => {
  const file = readFileSync(
    new URL(
      '../node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff',
      import.meta.url,
    ),
  )
  return opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
})()

/** The outlines of letters across the middle of the disc, as the view puts them: of one size, spaced alike. */
export function lettersOf(text: string): string {
  const size = text.length > 4 ? LETTERS.long : LETTERS.size
  const em = size / font.unitsPerEm
  const glyphs = text.split('').map((letter) => font.charToGlyph(letter))
  const width =
    glyphs.reduce((sum, { advanceWidth = 0 }) => sum + advanceWidth * em, 0) +
    LETTERS.spacing * (glyphs.length - 1)
  // capital letters: the middle of their height is the middle of the disc
  const base = (((font.tables.os2 as { sCapHeight?: number }).sCapHeight ?? 714) * em) / 2
  let x = -width / 2
  const paths = glyphs.map((glyph) => {
    const d = glyph.getPath(x, base, size).toPathData(3)
    x += (glyph.advanceWidth ?? 0) * em + LETTERS.spacing
    return d
  })
  return paths.join('')
}

/** An SVG for each type, by its name. `overrides` are laid over the values of each type. */
export function iconsOf(overrides: Record<string, object> = config.overrides) {
  for (const type of Object.keys(overrides))
    if (!typesOf().includes(type))
      throw new Error(`icons: an override for ${type}, which is no type`)
  const theme = themeOf('bw')
  const icons = new Map<string, string>()
  const body = (type: string) => {
    const { cap, ring } = theme.palette(type)
    return { cap, ring, reach: reachOf(type) }
  }
  for (const [type, kind] of Object.entries(named)) {
    const given = config.values[type]
    if (!given) throw new Error(`icons: no values for ${type}`)
    const values: Record<string | symbol, unknown> = { ...given, ...overrides[type] }
    if (type === 'Composite') values[MEMBERS] = MEMBER_COUNT
    const palette = theme.palette(type)
    const look = {
      theme,
      palette,
      off: new Set<string>(),
      chosen: false,
      time: 0,
      reach: reachOf(type),
    }
    const shapes = kind.shapes(values, look)
    if (!shapes.length) throw new Error(`icons: ${type} has no picture`)
    icons.set(type, svgOf(shapes, { body: body(type) }))
  }
  for (const type of NAMED) {
    const { name } = theme.palette(type)
    const shapes = iconOf(type, theme)
    icons.set(
      type,
      svgOf(shapes ?? [], {
        body: body(type),
        ...(shapes ? {} : { label: { path: lettersOf(labelOf(type)), color: name } }),
      }),
    )
  }
  const { width, height } = TIP_BOX
  for (const type of TEXTS) {
    const { ring, name, cap } = theme.palette(type)
    icons.set(
      type,
      svgOf([], {
        dashed: {
          width: width / NODE.radius,
          height: height / NODE.radius,
          color: ring,
          fill: cap,
        },
        label: { path: lettersOf(labelOf(type)), color: name },
      }),
    )
  }
  return icons
}

export const MARKS = { open: '<!-- <node-icons> -->', close: '<!-- </node-icons> -->' }

/** Where the icons are, from the root of the repository. */
export const ICONS = 'apps/web/assets/icons'

/** A type of the Web Audio API: its page of MDN is under its name. */
export const isApi = (type: string) => type.endsWith('Node') && type !== 'Composite'
const MDN = 'https://developer.mozilla.org/en-US/docs/Web/API/'

/**
 * Where a type is told about: MDN for a type of the browser, for the others a place in our own
 * documents (`file#heading`, from the root, as `config.links` has it). `dir` is the folder of the
 * file that links, from the root.
 */
export function hrefOf(type: string, dir = ICONS): string | undefined {
  if (isApi(type)) return MDN + type
  const link = config.links[type]
  if (!link) return undefined
  const [file, hash] = link.split('#')
  return path.posix.relative(dir || '.', file!) + (hash ? `#${hash}` : '')
}

/** The anchor that GitHub makes of a heading. */
export const slugOf = (heading: string) =>
  heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N} _-]/gu, '')
    .replaceAll(' ', '-')

/** Behind the table: as dark as the plates of the icons. */
const BACKGROUND = themeOf('bw').palette('misc').cap

/**
 * The icons as an HTML table, each with its name at its side, three to a row, linked to what
 * tells of the type. `dir` is the folder of the file that has the table, from the root.
 */
export function tableOf(names: readonly string[], dir = ICONS, across = 3) {
  const folder = path.posix.relative(dir || '.', ICONS) || '.'
  const rows: string[] = []
  for (let i = 0; i < names.length; i += across) {
    const cells = Array.from({ length: across }, (_, k) => {
      const name = names[i + k]
      if (!name) return `<td bgcolor="${BACKGROUND}"></td>`
      const image = `<img src="${folder}/${name}.svg" height="40" align="absmiddle">`
      const title = name.replace(/Node$/, '')
      const href = hrefOf(name, dir)
      const text = href ? `<a href="${href}" title="${name}">${title}</a>` : title
      return `<td bgcolor="${BACKGROUND}">${image} ${text}</td>`
    })
    rows.push(`<tr>${cells.join('')}</tr>`)
  }
  return `<table bgcolor="${BACKGROUND}">\n${rows.join('\n')}\n</table>`
}

/** The table between its marks. */
export const blockOf = (names: readonly string[], dir?: string) =>
  `${MARKS.open}\n${tableOf(names, dir)}\n${MARKS.close}`

/** `text` with what is between its marks replaced, or nothing if it has no marks. */
export function replaced(text: string, block: string): string | undefined {
  const from = text.indexOf(MARKS.open)
  const to = text.indexOf(MARKS.close, from)
  if (from < 0 || to < 0) return undefined
  return text.slice(0, from) + block + text.slice(to + MARKS.close.length)
}

/** The README of the icons, for a table. */
export const readmeOf = (names: readonly string[]) =>
  `# Node icons\n\nMade by \`vp run icons\` from the pictures of the 3D view. Values: \`apps/web/scripts/icons.config.ts\`.\n\n${blockOf(names)}\n`
