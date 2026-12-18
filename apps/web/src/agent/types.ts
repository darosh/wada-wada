// What every call of the agent API answers.

export interface AgentError {
  /** For a program to tell: `busy`, `syntax`, `ambiguous`, `refused`, … */
  code: string
  message: string
  /** What to try next. */
  hint?: string
}

/** The result of a call: `ok`, and what the call gives, or why not. */
export type Result<T extends object> = ({ ok: true } & T) | { ok: false; error: AgentError }

export const fail = (
  code: string,
  message: string,
  hint?: string,
): { ok: false; error: AgentError } => ({
  ok: false,
  error: { code, message, ...(hint === undefined ? {} : { hint }) },
})

/** A JSON Schema of an object. */
export interface ObjectSchema {
  type: 'object'
  properties?: Record<string, unknown>
  required?: string[]
  additionalProperties?: boolean
}

/** A tool of the API as an agent is told of it, and as WebMCP registers it. */
export interface ActionSchema {
  name: 'describe' | 'snapshot' | 'act' | 'query' | 'optimize' | 'observe' | 'check'
  description: string
  input: ObjectSchema
}
