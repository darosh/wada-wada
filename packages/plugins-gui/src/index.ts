// The windows of the plugins of `@wada-wada/plugins`. A host that shows them loads this beside it: on load it tells the host how to make the
// window of a node and what to say of it (`__w.guiHandler`), so a script, which imports only the plugins, has none of this code.
import type { JigNode } from '@wada-wada/plugins'
import { createJigGui } from './jig-gui.ts'
import { aboutRows } from './jig-text.ts'
import { wamGui, type WamPanelParam } from './wam-panel.ts'

export { createJigGui } from './jig-gui.ts'
export type { Gui } from './jig-gui.ts'
export { aboutRows } from './jig-text.ts'
export { wamGui, wamPanel, wamPorts } from './wam-panel.ts'
export type { WamPanelParam } from './wam-panel.ts'

/** What a host tells a handler of the module that it is making a window for. */
export interface GuiHost {
  key: string
  /** The GUI that the module made itself, when it has one. */
  own?: HTMLElement
  /** What the module says its parameters are (nothing for a Jig, which has its ports). */
  params: Record<string, WamPanelParam>
  setParam(id: string, value: number): void
}

export interface GuiWindow {
  element: HTMLElement
  /** Tells what the module says a value is, as it changes by other means. */
  update?(id: string, value: number): void
  dispose?(): void
}

export interface GuiHandler {
  /** The window of the node, or nothing when it is not one that this makes a window for. */
  window(node: AudioNode, host: GuiHost): Promise<GuiWindow | undefined>
  /** What the node says of itself, as the lines of a table. */
  info(node: AudioNode): [string, string][] | undefined
}

const isJig = (node: AudioNode): node is JigNode =>
  typeof (node as Partial<JigNode>).profile?.label === 'string' &&
  typeof (node as Partial<JigNode>).gui?.file === 'function'

/** A Jig has its window, and a module that is not one has its parameters as the same panel, and its own GUI as the other part. */
export const guiHandler: GuiHandler = {
  async window(node, host) {
    if (isJig(node)) return createJigGui(node)
    if (!Object.keys(host.params).length && !host.own) return undefined
    return wamGui(host.params, (id, value) => host.setParam(id, value), `wam-${host.key}`, host.own)
  },
  info: (node) => (isJig(node) ? aboutRows(node.profile) : undefined),
}

;(globalThis as { __w?: { guiHandler?: (handler: GuiHandler) => void } }).__w?.guiHandler?.(
  guiHandler,
)
