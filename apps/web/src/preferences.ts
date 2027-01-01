// What the user chose of the 3D view, kept in the browser for the next visit.
import { FRAME_RATES, shapeNames, type FrameRate, type Shape } from './capture.ts'

/** The lengths of a render of a video that the menu offers, in seconds. */
export const RENDER_SECONDS = [15, 30, 60, 120] as const
export type RenderSeconds = (typeof RENDER_SECONDS)[number]

export interface Preferences {
  names: boolean
  types: boolean
  /** Classes of the code show their `@label`. */
  labels: boolean
  balls: boolean
  grid: boolean
  /** The panel with the facts of the selected node or link. */
  info: boolean
  /** The pictures of its signal, along the bottom. */
  wave: boolean
  history: boolean
  spectrum: boolean
  stereo: boolean
  loudness: boolean
  /** The roll of the notes of the selected MIDI node. */
  midi: boolean
  /** The frame rate in the corner. */
  fps: boolean
  /** The camera films the patch by itself while it plays. */
  autopilot: boolean
  /** The signal dots that run along the links. */
  flowFx: boolean
  /** Recorders of the code make takes. */
  recorder: boolean
  /** Play renders the code offline, on the time of the render: see `Session.offline`. */
  offline: boolean
  /** The autopilot selects the nodes that it films. */
  autopilotSelects: boolean
  /** A solo that is switched on takes the place of the others. */
  exclusiveSolo: boolean
  /** Editing is on: values changed in the graph are written into the code. */
  pen: boolean
  /** What an agent runs sends nothing to the output. */
  silentAgent: boolean
  /** The graph of the frames is drawn in a video recording. */
  diagnose: boolean
  /** A recorded sound ends with a long fade out. */
  fadeOut: boolean
  /** The 3D view smooths its edges. */
  antialias: boolean
  /** How much of the notes of a dropped MIDI file must stay, 0.5 to 1. */
  midiFidelity: number
  /** The shape of the picture of a video recording. */
  shape: Shape
  /** The frames a second of a video recording. */
  videoFps: FrameRate
  /** How long a render of a video lasts when the scenario has no length of its own, in seconds. */
  renderSeconds: RenderSeconds
  theme: string
}

const KEY = 'wada-wada:view'

/** What was kept, as far as it is of the right kind. Never throws: storage may be off. */
export function recall(themes: readonly string[]): Partial<Preferences> {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (!found || typeof found !== 'object') return {}
    const kept: Partial<Preferences> = {}
    for (const key of [
      'names',
      'types',
      'labels',
      'balls',
      'grid',
      'info',
      'wave',
      'history',
      'spectrum',
      'stereo',
      'loudness',
      'midi',
      'fps',
      'autopilot',
      'flowFx',
      'recorder',
      'offline',
      'autopilotSelects',
      'exclusiveSolo',
      'silentAgent',
      'diagnose',
      'fadeOut',
      'antialias',
      'pen',
    ] as const) {
      const value = (found as Record<string, unknown>)[key]
      if (typeof value === 'boolean') kept[key] = value
    }
    const { midiFidelity } = found as Record<string, unknown>
    if (typeof midiFidelity === 'number' && midiFidelity >= 0.5 && midiFidelity <= 1)
      kept.midiFidelity = midiFidelity
    const { shape } = found as Record<string, unknown>
    if (typeof shape === 'string' && (shapeNames as string[]).includes(shape))
      kept.shape = shape as Shape
    const { videoFps } = found as Record<string, unknown>
    if ((FRAME_RATES as readonly unknown[]).includes(videoFps))
      kept.videoFps = videoFps as FrameRate
    const { renderSeconds } = found as Record<string, unknown>
    if ((RENDER_SECONDS as readonly unknown[]).includes(renderSeconds))
      kept.renderSeconds = renderSeconds as RenderSeconds
    const { theme } = found as Record<string, unknown>
    if (typeof theme === 'string' && themes.includes(theme)) kept.theme = theme
    return kept
  } catch {
    return {}
  }
}

export function remember(preferences: Preferences) {
  try {
    localStorage.setItem(KEY, JSON.stringify(preferences))
  } catch {
    // full or not allowed: the choice is only for this visit
  }
}

const SCRIPT = 'wada-wada:script'

/** The script as the user last edited it, with the name of its file. */
export function recallScript(): { code: string; filename: string } | undefined {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(SCRIPT) ?? 'null')
    if (!found || typeof found !== 'object') return undefined
    const { code, filename } = found as Record<string, unknown>
    if (typeof code !== 'string' || typeof filename !== 'string') return undefined
    return { code, filename }
  } catch {
    return undefined
  }
}

export function rememberScript(code: string, filename: string) {
  try {
    localStorage.setItem(SCRIPT, JSON.stringify({ code, filename }))
  } catch {
    // full or not allowed: the edit is only for this visit
  }
}

const INPUTS = 'wada-wada:inputs'

/** The input device the user chose for each node, by its id, as the browser named it. */
export function recallInputs(): Record<string, string> {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(INPUTS) ?? 'null')
    if (!found || typeof found !== 'object') return {}
    return Object.fromEntries(
      Object.entries(found).filter(
        (e): e is [string, string] => typeof e[1] === 'string' && !!e[1],
      ),
    )
  } catch {
    return {}
  }
}

export function rememberInputs(inputs: Record<string, string>) {
  try {
    if (Object.keys(inputs).length) localStorage.setItem(INPUTS, JSON.stringify(inputs))
    else localStorage.removeItem(INPUTS)
  } catch {
    // full or not allowed: the choice is only for this visit
  }
}

const LISTENING = 'wada-wada:listening'

/** The user allowed documents that ask for an audio input the origin of the page, for good. */
export function recallListening() {
  try {
    return localStorage.getItem(LISTENING) === 'yes'
  } catch {
    return false
  }
}

export function rememberListening(on = true) {
  try {
    if (on) localStorage.setItem(LISTENING, 'yes')
    else localStorage.removeItem(LISTENING)
  } catch {
    // full or not allowed: it is only for this visit
  }
}

const OUTPUT = 'wada-wada:output'
const OUTPUTS = 'wada-wada:outputs'

/**
 * The output device the user chose for each destination, by its id, as the browser named it. The
 * one device of an earlier visit, which was for the only destination, is the first one's.
 */
export function recallOutputs(): Record<string, string> {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(OUTPUTS) ?? 'null')
    if (found && typeof found === 'object')
      return Object.fromEntries(
        Object.entries(found).filter(
          (e): e is [string, string] => typeof e[1] === 'string' && !!e[1],
        ),
      )
    const old: unknown = JSON.parse(localStorage.getItem(OUTPUT) ?? 'null')
    const label = old && typeof old === 'object' ? (old as Record<string, unknown>).label : ''
    return typeof label === 'string' && label ? { destination: label } : {}
  } catch {
    return {}
  }
}

export function rememberOutputs(outputs: Record<string, string>) {
  try {
    localStorage.removeItem(OUTPUT)
    if (Object.keys(outputs).length) localStorage.setItem(OUTPUTS, JSON.stringify(outputs))
    else localStorage.removeItem(OUTPUTS)
  } catch {
    // full or not allowed: the choice is only for this visit
  }
}
