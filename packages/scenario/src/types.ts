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

export type Command = { line: number } & (
  | { kind: 'step'; step: Step; as?: string; try: boolean }
  | { kind: 'wait'; ms: number }
  | { kind: 'speed'; factor: number }
  | { kind: 'reset' }
  | { kind: 'ui'; action: UiAction }
  | { kind: 'expect'; expect: Expectation }
)

export interface Scenario {
  commands: Command[]
}

export interface ParseError {
  line: number
  message: string
}
