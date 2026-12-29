// The icons of the node types: their pictures in the 3D view, as SVG, in the black and white theme.
import { NODE } from '../../ui-3d/src/config.ts'
import { centerOf, widthOf } from '../../ui-3d/src/footprint.ts'
import { labelOf } from '../../ui-3d/src/labels.ts'
import { iconOf } from '../../ui-3d/src/nodes/icons.ts'
import { composite, MEMBERS } from '../../ui-3d/src/nodes/composite.ts'
import { kinds } from '../../ui-3d/src/nodes/index.ts'
import type { NodeKind } from '../../ui-3d/src/nodes/kind.ts'
import { wam } from '../../ui-3d/src/nodes/wam.ts'
import { worklet } from '../../ui-3d/src/nodes/worklet.ts'
import { svgOf } from '../../ui-3d/src/svg.ts'
import { themeOf } from '../../ui-3d/src/theme.ts'
import * as config from './icons.config.ts'

/** Nodes that are only their text: they have no picture. */
export const TEXTS = new Set(['Tip', 'Info'])

/** Types that the view has no picture for: it writes their short name. */
export const NAMED = [
  'ScriptProcessorNode',
  'MediaElementAudioSourceNode',
  'MediaStreamAudioSourceNode',
  'MediaStreamAudioDestinationNode',
]

/**
 * The types with icons that are not in `kinds`: what a class of the code can be, each with
 * its own icon, though some look the same for now, and the instrument.
 */
const extra: Record<string, NodeKind> = {
  Wam: wam,
  Jig: worklet,
  Composite: composite,
  Instrument: { ...worklet, shapes: (_, { theme }) => iconOf('Instrument', theme) ?? [] },
}

const named: Record<string, NodeKind> = {
  ...Object.fromEntries(Object.entries(kinds).filter(([type]) => !TEXTS.has(type))),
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
export const typesOf = () => [...Object.keys(named), ...NAMED]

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
    icons.set(type, svgOf([], { body: body(type), label: { text: labelOf(type), color: name } }))
  }
  return icons
}

/** The README: each icon over its name, six to a row, narrow enough for GitHub without scrolling. */
export function tableOf(names: readonly string[], across = 6) {
  const header = `|${' |'.repeat(across)}`
  const rule = `|${' :-: |'.repeat(across)}`
  const rows: string[] = []
  for (let i = 0; i < names.length; i += across) {
    const cells = Array.from({ length: across }, (_, k) => {
      const name = names[i + k]
      return name
        ? `<img src="${name}.svg" height="40"><br><sub>${name.replace(/Node$/, '')}</sub>`
        : ' '
    })
    rows.push(`| ${cells.join(' | ')} |`)
  }
  return `# Node icons\n\nMade by \`vp run icons\` from the pictures of the 3D view. Values: \`apps/web/scripts/icons.config.ts\`.\n\n${[header, rule, ...rows].join('\n')}\n`
}
