// The commands of a scenario that are for the whole page: the theme, the camera, a shot, an example.
import type { PageAction, Pose } from '@wada-wada/scenario'

/** What takes the picture of the window: a driver that runs the app puts it on the page. */
export interface Capture {
  shot(name: string): Promise<void>
}

declare global {
  interface Window {
    __wadaCapture?: Capture
  }
}

/** The HUD fades in 0.4 s, and a frame more to be drawn. */
export const FADE_MS = 500

export interface PageHost {
  themeNames: readonly string[]
  setTheme(name: string): void
  /** The examples, by name, with the name of the file of each. */
  examples: Record<string, string>
  filenames: Record<string, string>
  load(code: string, filename: string): void
  /** Selects what a click does: a node, a cable or a tip; none clears the selection. */
  select(id: string | undefined): void
  /** The ids of the nodes and cables that can be selected. */
  ids(): string[]
  /** Pins the HUD shown or hidden; none lets it go, to come and go with what the user does. */
  hud(show: boolean | undefined): void
  /** Shows or hides the facts of the selected node. */
  info(show: boolean): void
  /** Shows or hides the debug view of the 3D view. */
  debug(show: boolean): void
  /** Switches Flow FX, the signals that run along the links. */
  flow(show: boolean): void
  /** Shows or hides the frame rate meter. */
  fps(show: boolean): void
  /** Starts a recording of the sound, or of the picture with it, or ends the one that is on. Says why not. */
  record(mode: 'audio' | 'video' | 'stop'): Promise<string | undefined>
  view():
    | { pose(): Pose | undefined; putAt(pose: Pose): void; flyTo(pose: Pose, ms: number): void }
    | undefined
  /** Takes away what is over the picture, and gives what brings it back. */
  bare(): Promise<() => void>
}

/** What the app gives for the commands of the page: the dock adds the hiding of the code. */
export type PageParts = Omit<PageHost, 'bare'> & {
  /** The HUD goes at once. */
  hush(): void
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Does a command of the page. A text is why it could not. */
export function pageActions(host: PageHost) {
  return async (action: PageAction): Promise<string | void> => {
    if (action.do === 'theme') {
      if (!host.themeNames.includes(action.name))
        return `unknown theme "${action.name}": ${host.themeNames.join(', ')}`
      host.setTheme(action.name)
    } else if (action.do === 'loadExample') {
      const code = host.examples[action.name]
      if (code === undefined)
        return `unknown example "${action.name}": ${Object.keys(host.examples).join(', ')}`
      host.load(code, host.filenames[action.name]!)
    } else if (action.do === 'select') {
      if (action.node !== undefined && !host.ids().includes(action.node))
        return `no node or cable ${action.node}`
      host.select(action.node)
    } else if (action.do === 'hud') {
      host.hud(action.show)
    } else if (action.do === 'info') {
      host.info(action.show)
    } else if (action.do === 'debug') {
      host.debug(action.show)
    } else if (action.do === 'flow') {
      host.flow(action.show)
    } else if (action.do === 'fps') {
      host.fps(action.show)
    } else if (action.do === 'record') {
      return await host.record(action.mode)
    } else if (action.do === 'camera') {
      const view = host.view()
      if (!view?.pose()) return 'there is no camera yet: nothing is shown'
      if (action.over === undefined) view.putAt(action.pose)
      else view.flyTo(action.pose, action.over)
    } else {
      const capture = window.__wadaCapture
      if (!capture) return
      const back = await host.bare()
      try {
        await pause(FADE_MS)
        await capture.shot(action.name ?? 'shot')
      } finally {
        back()
      }
    }
  }
}
