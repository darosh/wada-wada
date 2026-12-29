// The icons of the node types: their pictures in the 3D view, as SVG, in the black and white theme.
import { composite, MEMBERS } from '../../ui-3d/src/nodes/composite.ts'
import { kinds } from '../../ui-3d/src/nodes/index.ts'
import type { NodeKind } from '../../ui-3d/src/nodes/kind.ts'
import { wam } from '../../ui-3d/src/nodes/wam.ts'
import { svgOf } from '../../ui-3d/src/svg.ts'
import { themeOf } from '../../ui-3d/src/theme.ts'
import * as config from './icons.config.ts'

/** Nodes that are only their text: they have no picture. */
export const TEXTS = new Set(['Tip', 'Info'])

/** The types with icons: those of the view, and the three that a class of the code can be. */
const named: Record<string, NodeKind> = {
  ...Object.fromEntries(Object.entries(kinds).filter(([type]) => !TEXTS.has(type))),
  Wam: wam,
  Composite: composite,
}

/** How many nodes the hub of a composite is made of. */
const MEMBER_COUNT = 3

/** An SVG for each type, by its name. `overrides` are laid over the values of each type. */
export function iconsOf(overrides: Record<string, object> = config.overrides) {
  for (const type of Object.keys(overrides))
    if (!(type in named)) throw new Error(`icons: an override for ${type}, which is no type`)
  const theme = themeOf('bw')
  const icons = new Map<string, string>()
  for (const [type, kind] of Object.entries(named)) {
    const given = config.values[type]
    if (!given) throw new Error(`icons: no values for ${type}`)
    const values: Record<string | symbol, unknown> = { ...given, ...overrides[type] }
    if (type === 'Composite') values[MEMBERS] = MEMBER_COUNT
    const look = {
      theme,
      palette: theme.palette(type),
      off: new Set<string>(),
      chosen: false,
      time: 0,
      reach: config.reaches[type],
    }
    const shapes = kind.shapes(values, look)
    if (!shapes.length) throw new Error(`icons: ${type} has no picture`)
    icons.set(type, svgOf(shapes))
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
        ? `<img src="${name}.svg" width="40"><br><sub>${name.replace(/Node$/, '')}</sub>`
        : ' '
    })
    rows.push(`| ${cells.join(' | ')} |`)
  }
  return `# Node icons\n\nMade by \`vp run icons\` from the pictures of the 3D view. Values: \`apps/web/scripts/icons.config.ts\`.\n\n${[header, rule, ...rows].join('\n')}\n`
}
