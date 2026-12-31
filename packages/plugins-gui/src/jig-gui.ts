// The window of a Jig: what its skin draws, the controls that are made of the ports that no skin draws, and its editor (`jig:ui`). It is
// made of a node, which it needs nothing else of than `@wada-wada/plugins` gives (`node.gui`), so a script that only plays a plugin does
// not have this code.
import {
  clamp,
  directory,
  rebase,
  type JigGuiHost,
  type JigNode,
  type JigPort,
  type JigProfile,
} from '@wada-wada/plugins'
import { createEditor } from './jig-ui.ts'
import { pageTheme } from './jig-theme.ts'
import { createHtmlSkinPanel, type SkinPanel } from './jig-skin-html.ts'
import { createPanel, guiBox, markPart } from './jig-panel.ts'
import { createSvgSkinPanel, readSkin } from './jig-skin-svg.ts'

let panels = 0

/** What the controls do: the plugin is set, and the panel is told what was applied. */
const operate =
  (set: (symbol: string, value: number) => number | undefined, panel: () => SkinPanel) =>
  (symbol: string, value: number) => {
    const applied = set(symbol, value)
    if (applied !== undefined) panel().update(symbol, applied)
  }

/**
 * The skin of the plugin, fetched and checked: what makes its panel once it is told how to set a
 * parameter. Nothing when the plugin has none. The skin is data and runs nothing.
 */
async function skinPanel(
  profile: JigProfile,
  host: JigGuiHost,
): Promise<
  ((set: (symbol: string, value: number) => number | undefined) => SkinPanel) | undefined
> {
  const resource = profile.skin
  if (!resource) return undefined
  const scope = `jig${++panels}`
  const location = host.where(resource.location)
  const bytes = await host.file(location, resource.integrity, 'skin')
  const text = new TextDecoder().decode(bytes)
  if (resource.mediaType === 'text/html')
    return (set) => {
      const made: { panel?: SkinPanel } = {}
      made.panel = createHtmlSkinPanel(
        text,
        profile.ports,
        operate(set, () => made.panel!),
        scope,
      )
      return made.panel
    }
  const skin = readSkin(text, location)
  const art = rebase(skin.artwork.location, directory(skin.base), directory(location))
  const artwork = new TextDecoder().decode(
    await host.file(art, skin.artwork.integrity, 'skin artwork'),
  )
  return (set) => {
    const made: { panel?: SkinPanel } = {}
    made.panel = createSvgSkinPanel(
      skin,
      artwork,
      profile.ports,
      operate(set, () => made.panel!),
      scope,
    )
    return made.panel
  }
}

export interface Gui {
  element: HTMLElement
  /** Ends what keeps it up to date, and what listens for its editor. */
  dispose(): void
}

/** The window of a Jig, or nothing for one that has neither a skin, nor ports, nor an editor. */
export async function createJigGui(node: JigNode): Promise<Gui | undefined> {
  const { profile, gui: host } = node
  const parts: HTMLElement[] = []
  const stops: (() => void)[] = []
  const { theme, fromApp } = pageTheme()
  const values = () =>
    Object.fromEntries(
      profile.ports.map((p) => [p.symbol, node.parameters.get(p.symbol)?.value ?? p.default]),
    )
  const set = (symbol: string, value: number) => {
    const port = profile.ports.find((p) => p.symbol === symbol)
    const param = node.parameters.get(symbol)
    if (!port || !param) return undefined
    param.value = clamp(port.type === 'float' ? value : Math.round(value), port.min, port.max)
    return param.value
  }
  // the panel is made here too: a skin that breaks the rules is found as it is built
  const panel = await skinPanel(profile, host)
    .then((make) => make?.(set))
    .catch((error) => {
      // a skin that fails leaves the controls that are made from the ports, and the editor
      console.warn(`${profile.label}: the skin is not used: ${error?.message ?? error}`)
      return undefined
    })
  // the panels, and the ports that each draws
  const mounted: SkinPanel[] = []
  const mount = (skin: SkinPanel, into: HTMLElement[]) => {
    for (const warning of skin.warnings) console.warn(`${profile.label}: skin: ${warning}`)
    into.push(skin.element)
    mounted.push(skin)
    // the places of the hit areas are known with a layout, which the element has once it is in the document
    const watch = new ResizeObserver(() => skin.fit?.())
    watch.observe(skin.element)
    stops.push(() => watch.disconnect())
  }
  if (panel) mount(panel, parts)
  const skinned = new Set(mounted.flatMap((m) => [...m.bound]))
  const shown = new Map<SkinPanel, Record<string, number>>()
  const sync = () => {
    for (const [symbol, value] of Object.entries(values()))
      for (const m of mounted)
        if (m.bound.has(symbol) && shown.get(m)?.[symbol] !== value) {
          m.update(symbol, value)
          shown.set(m, { ...shown.get(m), [symbol]: value })
        }
  }
  // the ports that no skin draws are drawn from the declaration, beside the editor, which does not replace them
  const loose = profile.ports.filter((p) => !skinned.has(p.symbol))
  const generated: HTMLElement[] = []
  // one line for what a control does, under the controls: it is the same height whether it is
  // empty or not, so that nothing moves when the pointer goes over a control
  const line = document.createElement('div')
  line.setAttribute('aria-hidden', 'true')
  line.style.cssText = `height:calc(2.8em + 4px);overflow:hidden;padding:4px 6px 0;box-sizing:border-box;font:12px/1.4 ${theme.font};color:${theme.dim}`
  const describe = (port: JigPort | null) => {
    line.replaceChildren()
    if (!port?.comment) return
    const name = document.createElement('b')
    name.textContent = port.name
    line.append(name, document.createTextNode(` ${port.comment}`))
  }
  if (loose.length) {
    const made: { panel?: SkinPanel } = {}
    made.panel = createPanel(
      loose,
      operate(set, () => made.panel!),
      `jig-gen${++panels}`,
      describe,
      theme,
    )
    mount(made.panel, generated)
  }
  if (generated.length) generated.push(line)
  // what is made of the ports is one part of the window, and the editor another: the window shows them as it is told
  const controls = [...parts, ...generated]
  parts.length = 0
  parts.push(...controls)
  markPart('params', 'Params', ...controls)
  // the room between the controls and the editor goes with the controls
  if (profile.ui && controls.length) controls.at(-1)!.style.marginBottom = '12px'
  const timer = setInterval(sync, 100)
  stops.push(() => clearInterval(timer))
  sync()
  // the editor of the plugin has a height of its own, so it is last
  if (profile.ui) {
    const bytes = await host.file(host.where(profile.ui.location), profile.ui.integrity, 'editor')
    const editor = createEditor(
      new TextDecoder().decode(bytes),
      {
        profile,
        values,
        set,
        toProcessor: (payload) => host.toProcessor(payload),
        fromProcessor: (listener) => host.fromProcessor(listener),
      },
      fromApp ? theme : undefined,
    )
    markPart('editor', 'GUI', editor.element)
    parts.push(editor.element)
    stops.push(() => editor.dispose())
  }
  if (!parts.length) return undefined
  return {
    element: guiBox(theme.scheme, parts),
    dispose: () => {
      for (const stop of stops) stop()
    },
  }
}
