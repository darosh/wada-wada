// What the agent did, kept in the browser for the user to read: one entry for each call, of the
// latest session only. A session is a run of calls with no gap of more than a quarter of an hour;
// the first call after a longer gap begins a new one, and the old one is dropped.

export interface LogEntry {
  /** When the call came, as an ISO time. */
  at: string
  tool: string
  /** What was asked. Code is not kept, only what it was: see `describeCode`. */
  input: unknown
  ok: boolean
  /** How long the call took, in ms. */
  ms: number
  /** The code of the error, when the call failed. */
  error?: string
  /** For `act`: what became of each step. */
  steps?: unknown
}

export interface Session {
  /** When the first call came, as an ISO time. */
  started: string
  entries: LogEntry[]
}

export const LOG_KEY = 'wada-wada:agent-session'
/** A call after a gap this long, in ms, begins a new session. */
export const SESSION_GAP = 15 * 60_000
const MAX_ENTRIES = 500
const MAX_BYTES = 200_000
const MAX_TEXT = 300

/** What is told of a text of code in place of the text: how long it is, and where it begins. */
export interface CodeMeta {
  lines: number
  first: string
}

/** The number of lines of a text, and its first line that has something in it, cut. */
export function describeCode(code: string): CodeMeta {
  const text = code.replace(/\n$/, '')
  const first = text.split('\n').find((line) => line.trim() !== '') ?? ''
  return {
    lines: text === '' ? 0 : text.split('\n').length,
    first: first.trim().length > 80 ? `${first.trim().slice(0, 80)}…` : first.trim(),
  }
}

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

/** What a call asked, with the code of its steps told in meta and the bytes of a file counted. */
function summarize(tool: string, input: unknown): unknown {
  const asked = (input ?? {}) as { steps?: unknown }
  if (tool !== 'act' || !Array.isArray(asked.steps)) return shorten(input ?? {})
  return {
    ...(shorten({ ...asked, steps: undefined }) as object),
    steps: asked.steps.map((step: Record<string, unknown>) => {
      if (!step || typeof step !== 'object') return shorten(step)
      const { code, base64, ...rest } = step
      return {
        ...(shorten(rest) as object),
        ...(typeof code === 'string' ? { code: describeCode(code) } : {}),
        ...(typeof base64 === 'string' ? { bytes: Math.floor((base64.length * 3) / 4) } : {}),
      }
    }),
  }
}

const listeners = new Set<() => void>()

/** Calls `listener` when the log changes. Gives the function that stops it. */
export function onLog(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The session that was kept, as far as it is of the right kind. Never throws: storage may be off. */
export function readSession(): Session | undefined {
  try {
    const found = JSON.parse(localStorage.getItem(LOG_KEY) ?? 'null') as Partial<Session> | null
    return found && typeof found.started === 'string' && Array.isArray(found.entries)
      ? (found as Session)
      : undefined
  } catch {
    return undefined
  }
}

/** The calls of the session that was kept. */
export const readLog = (): LogEntry[] => readSession()?.entries ?? []

export function clearLog() {
  try {
    localStorage.removeItem(LOG_KEY)
  } catch {
    // nothing to clear
  }
  for (const listener of listeners) listener()
}

/** Adds a call to the session, which is a new one after a gap of 15 minutes. Never throws. */
export function logCall(tool: string, input: unknown, result: unknown, ms = 0, now = Date.now()) {
  try {
    const answer = (result ?? {}) as {
      ok?: boolean
      error?: { code?: string }
      steps?: { ok?: boolean }[]
    }
    const entry: LogEntry = {
      at: new Date(now).toISOString(),
      tool,
      input: summarize(tool, input),
      // a call of steps worked when each of them did
      ok:
        answer.ok === true &&
        (!Array.isArray(answer.steps) || answer.steps.every((step) => step?.ok !== false)),
      ms: Math.round(ms),
      ...(answer.error?.code ? { error: answer.error.code } : {}),
      ...(tool === 'act' && answer.steps ? { steps: shorten(answer.steps) } : {}),
    }
    const kept = readSession()
    const last = kept?.entries.at(-1)
    const same = kept && last && now - Date.parse(last.at) <= SESSION_GAP
    const session: Session = same ? kept : { started: entry.at, entries: [] }
    session.entries = [...session.entries, entry].slice(-MAX_ENTRIES)
    while (session.entries.length > 1 && JSON.stringify(session).length > MAX_BYTES)
      session.entries.shift()
    localStorage.setItem(LOG_KEY, JSON.stringify(session))
  } catch {
    // the call is not to fail because of what is kept of it
  } finally {
    for (const listener of listeners) listener()
  }
}
