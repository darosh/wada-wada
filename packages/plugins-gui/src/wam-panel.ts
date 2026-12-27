// The controls of a Web Audio Module that has parameters and no GUI of its own for them, or has one and is shown beside it: the
// same panel that a Jig gets from its ports (`createPanel`), so that how a parameter looks and behaves is said in one place. A
// module says what its parameters are as `getParameterInfo` does; each is made a port, which is all that the panel reads.
import { PANEL_WIDTH, createPanel, guiBox, markPart } from './jig-panel.ts'
import type { JigPort } from '@wada-wada/plugins'
import type { SkinPanel } from './jig-skin-html.ts'
import { pageTheme, type JigTheme } from './jig-theme.ts'
import { unitIriOf } from './jig-text.ts'

const LV2 = 'http://lv2plug.in/ns/lv2core#'

/** A parameter as the page of a module says it. */
export interface WamPanelParam {
  label?: string
  min: number
  max: number
  default: number
  type: 'float' | 'int' | 'boolean' | 'choice'
  choices?: string[]
  units?: string
}

/** The parameters of a module as the ports of a plugin, in the order that it listed them. */
export function wamPorts(info: Record<string, WamPanelParam>): JigPort[] {
  return Object.entries(info).map(([symbol, p], index) => {
    const choices = p.type === 'choice' ? p.choices : undefined
    const unitIri = unitIriOf(p.units)
    return {
      symbol,
      name: p.label || symbol,
      default: p.default,
      min: p.min,
      max: p.max,
      index,
      type: p.type,
      ...(choices ? { choices } : {}),
      ...(p.units ? { units: p.units } : {}),
      ...(unitIri ? { unitIri } : {}),
      properties: choices ? [`${LV2}enumeration`] : p.type === 'boolean' ? [`${LV2}toggled`] : [],
      scalePoints: choices ? choices.map((label, i) => ({ label, value: p.min + i })) : [],
    }
  })
}

/**
 * The panel of a module's parameters. `set` is told what the person does; `update` is given what the module says
 * the values are, as they change by other means.
 */
export function wamPanel(
  info: Record<string, WamPanelParam>,
  set: (id: string, value: number) => void,
  scope: string,
  theme?: JigTheme,
): SkinPanel {
  return createPanel(wamPorts(info), set, scope, undefined, theme)
}

/**
 * The window of a module: its parameters as the panel of a Jig, and its own GUI when it has one. The two are shown one at a
 * time, as radio buttons are: a module has no say in what its parameters look like, and its own GUI is not made for ours.
 */
export function wamGui(
  info: Record<string, WamPanelParam>,
  set: (id: string, value: number) => void,
  scope: string,
  own?: HTMLElement,
  /** Default: the colours of the page, as the window of a Jig has them. */
  theme: JigTheme = pageTheme().theme,
) {
  const panel = Object.keys(info).length ? wamPanel(info, set, scope, theme) : undefined
  const parts: HTMLElement[] = []
  if (panel) {
    markPart('params', 'Params', panel.element)
    // the GUI of the module is as wide as it is, and the window is not narrower than a panel is
    panel.element.style.width = PANEL_WIDTH
    panel.element.style.maxWidth = '100%'
    parts.push(panel.element)
  }
  if (own) {
    markPart('editor', 'GUI', own)
    parts.push(own)
  }
  if (!parts.length) return undefined
  const box = guiBox(theme.scheme, parts, 'max-content')
  if (panel && own) box.dataset.exclusive = 'true'
  return { element: box, update: (id: string, value: number) => panel?.update(id, value) }
}
