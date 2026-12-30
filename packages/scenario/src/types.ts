/** One step of the agent API, as `act` takes it. Kept loose: this package does not know the app's types. */
export type Step = { action: string; [field: string]: unknown }

export type Expectation =
  | { kind: 'restart'; n: number }
  | { kind: 'pending'; pending: boolean }
  | { kind: 'node'; id: string; type?: string; absent?: boolean }
  | { kind: 'edge'; id: string; absent?: boolean }
  | { kind: 'mix'; what: 'muted' | 'soloed' | 'bypassed'; node: string; on: boolean }
  | { kind: 'param'; node: string; param: string; op: '=' | '<' | '>'; value: number }
  | { kind: 'code'; text: string; absent: boolean }
  | { kind: 'check'; clean: boolean; code?: string }
  | { kind: 'level'; what: 'peak' | 'rms'; op: '<' | '>'; value: number }
  | { kind: 'error'; code: string }

/** What a scenario asks of the page itself, which only a target that is the whole app can do. */
export type UiAction = 'open editor' | 'close editor'

/** Where the camera is: what it looks at, the floor's height, its distance, tilt and turn. */
export interface Pose {
  x: number
  y: number
  z: number
  reach: number
  tilt: number
  yaw: number
}

/** What a scenario asks of the page that is more than showing the code: only the whole app does it. */
export type PageAction =
  | { do: 'theme'; name: string }
  /** Puts the camera at a pose; with `over` it flies there in that many ms and the scenario goes on meanwhile. */
  | { do: 'camera'; pose: Pose; over?: number }
  | { do: 'screenshot'; name?: string }
  /** Starts a recording of the sound or of the picture with it, or ends the one that is on. */
  | { do: 'record'; mode: 'audio' | 'video' | 'stop' }
  | { do: 'loadExample'; name: string }
  /** Selects a node (or a cable, or a tip), which shows its signal; none clears the selection. */
  | { do: 'select'; node?: string }
  /** The HUD is shown or hidden, whatever the user does or does not, until the run ends. */
  | { do: 'hud'; show: boolean }
  /** The facts of the selected node, which are hidden unless asked for. */
  | { do: 'info'; show: boolean }
  /** The debug view of the 3D view (the technical boxes in place of the discs). */
  | { do: 'debug'; show: boolean }
  /** Flow FX: the signals run along the links. */
  | { do: 'flow'; show: boolean }
  /** The frame rate meter. */
  | { do: 'fps'; show: boolean }

export type Command = { line: number } & (
  | { kind: 'step'; step: Step; as?: string; try: boolean }
  | { kind: 'wait'; ms: number }
  | { kind: 'speed'; factor: number }
  | { kind: 'reset' }
  | { kind: 'ui'; action: UiAction }
  | { kind: 'page'; action: PageAction }
  | { kind: 'expect'; expect: Expectation }
)

export interface Scenario {
  commands: Command[]
}

export interface ParseError {
  line: number
  message: string
}
