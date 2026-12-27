// What the user chose of the 3D view, kept in the browser for the next visit.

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
  /** The effects of the picture of the autopilot: bloom. */
  autopilotFx: boolean
  /** The autopilot selects the nodes that it films. */
  autopilotSelects: boolean
  /** A solo that is switched on takes the place of the others. */
  exclusiveSolo: boolean
  /** Editing is on: values changed in the graph are written into the code. */
  pen: boolean
  /** What an agent runs sends nothing to the output. */
  silentAgent: boolean
  /** How much of the notes of a dropped MIDI file must stay, 0.5 to 1. */
  midiFidelity: number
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
      'autopilotFx',
      'autopilotSelects',
      'exclusiveSolo',
      'silentAgent',
      'pen',
    ] as const) {
      const value = (found as Record<string, unknown>)[key]
      if (typeof value === 'boolean') kept[key] = value
    }
    const { midiFidelity } = found as Record<string, unknown>
    if (typeof midiFidelity === 'number' && midiFidelity >= 0.5 && midiFidelity <= 1)
      kept.midiFidelity = midiFidelity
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

const OUTPUT = 'wada-wada:output'

/** The name of the output device the user chose, as the browser showed it. */
export function recallOutput(): string | undefined {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(OUTPUT) ?? 'null')
    const label = found && typeof found === 'object' ? (found as Record<string, unknown>).label : ''
    return typeof label === 'string' && label ? label : undefined
  } catch {
    return undefined
  }
}

export function rememberOutput(label: string | undefined) {
  try {
    if (label) localStorage.setItem(OUTPUT, JSON.stringify({ label }))
    else localStorage.removeItem(OUTPUT)
  } catch {
    // full or not allowed: the choice is only for this visit
  }
}
