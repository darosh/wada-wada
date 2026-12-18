// What the agent did, kept in the browser for the user to read: one entry for each call. Only for
// someone who asked for it, by setting `wada-wada-agent-debug` in the localStorage.

export interface LogEntry {
  /** When the call came, as an ISO time. */
  at: string
  tool: string
  /** What was asked, long texts cut. */
  input: unknown
  ok: boolean
  /** The code of the error, when the call failed. */
  error?: string
  /** For `act`: what became of each step. */
  steps?: unknown
}

export const LOG_KEY = 'wada-wada:agent-log'
/** The log is kept only while this key is set in the storage, to whatever value. */
export const DEBUG_KEY = 'wada-wada-agent-debug'
const MAX_ENTRIES = 200
const MAX_BYTES = 500_000
const MAX_TEXT = 2000

/** A text that is too long, cut, with how much was left out. */
const shorten = (value: unknown): unknown => {
  if (typeof value === 'string')
    return value.length > MAX_TEXT
      ? `${value.slice(0, MAX_TEXT)}… (+${value.length - MAX_TEXT} characters)`
      : value
  if (Array.isArray(value)) return value.map(shorten)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, shorten(v)]))
  return value
}

/** What was kept. Never throws: storage may be off. */
export function readLog(): LogEntry[] {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]')
    return Array.isArray(found) ? (found as LogEntry[]) : []
  } catch {
    return []
  }
}

export function clearLog() {
  try {
    localStorage.removeItem(LOG_KEY)
  } catch {
    // nothing to clear
  }
}

/** Adds a call to the log, the oldest going when it is too long. Never throws. */
export function logCall(tool: string, input: unknown, result: unknown) {
  try {
    if (localStorage.getItem(DEBUG_KEY) === null) return
    const answer = (result ?? {}) as {
      ok?: boolean
      error?: { code?: string }
      steps?: { ok?: boolean }[]
    }
    const entry: LogEntry = {
      at: new Date().toISOString(),
      tool,
      input: shorten(input ?? {}),
      // a call of steps worked when each of them did
      ok:
        answer.ok === true &&
        (!Array.isArray(answer.steps) || answer.steps.every((step) => step?.ok !== false)),
      ...(answer.error?.code ? { error: answer.error.code } : {}),
      ...(tool === 'act' && answer.steps ? { steps: shorten(answer.steps) } : {}),
    }
    const log = [...readLog(), entry].slice(-MAX_ENTRIES)
    while (log.length > 1 && JSON.stringify(log).length > MAX_BYTES) log.shift()
    localStorage.setItem(LOG_KEY, JSON.stringify(log))
  } catch {
    // the call is not to fail because of what is kept of it
  }
}
