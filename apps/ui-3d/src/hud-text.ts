// What the view is given, and what its corner says about it.
import type { Graph } from '@wada-wada/graph'
import type { ThemeName } from './theme.ts'

export interface ViewState {
  graph: Graph
  /** Node and link ids. */
  selected: readonly string[]
  playing: boolean
  /** How many errors there are. */
  errors: number
  /** Changes when another document is loaded. */
  document: number
  /** Where nodes were put, by id, as `[q, r]`. */
  cells?: Record<string, readonly [number, number] | readonly [number, number, number]>
  /** Muted nodes, which are crossed out, by id. */
  muted?: readonly string[]
  /** Bypassed nodes, which have a slash, by id. */
  bypassed?: readonly string[]
  /** Nodes that a solo silences, which are dimmed. */
  silenced?: readonly string[]
  /** Soloed nodes, whose rims are dashed, by id. */
  soloed?: readonly string[]
  /** Links that mute or solo closed, which do not glow. */
  closed?: readonly string[]
  /** The values, by node, that cannot be edited. */
  locked?: Record<string, readonly string[]>
  /** The graph is still being found: how many nodes, of how many when that is known. */
  loading?: { found: number; expected?: number }
  /** Meshes are drawn as the lines of their triangles. */
  wireframe?: boolean
  /** Each node is drawn in a ball. */
  balls?: boolean
  /** The lines of the honeycomb are drawn. */
  grid?: boolean
  /** Nodes are shown as boxes with their params, in place of the honeycomb. */
  technical?: boolean
  /** Connection points face their peer as the camera turns, instead of staying put. */
  facingPorts?: boolean
  /** The colours, `neon` when not given. */
  theme?: ThemeName
  /** What the document is called. */
  title?: string
  /** The frame rate is shown. */
  hud?: boolean
  /** The autopilot films the patch while it plays. */
  autopilot?: boolean
  /** The picture of the autopilot has its effects: bloom. */
  autopilotFx?: boolean
  /** The autopilot selects the nodes that it films. */
  autopilotSelects?: boolean
  /** Where the scopes are on the page, in client pixels: the selected node is tied to their top edge. */
  scopes?: { x: number; y: number; width: number }
  /** The user is not doing anything: what is over the view fades out. */
  faded?: boolean
  /** Every node shows its name, not only the selected one and the one under the pointer. */
  names?: boolean
  /** The same, its type. */
  types?: boolean
  /** Nodes of a class with a label show it, in place of their picture. */
  labels?: boolean
  /** The `@label` of the classes of the code, by class name. */
  classLabels?: Record<string, string>
  /** Nodes that no cable can be drawn from or to, with the reason. */
  unwired?: Record<string, string>
  /** Connections can be made: the editor has the code. */
  connectable?: boolean
  /** Pixels from the left that something else covers, which the corner stays clear of. */
  inset?: number
}

/** What the corner says: only the frame rate, and only while the hud is shown. */
export function hudLines(state: ViewState, fps?: number): string[] {
  return state.hud === false || fps === undefined ? [] : [`${fps}`]
}
