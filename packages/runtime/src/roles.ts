// What the parameters of an instrument stand for, and the arguments to call it with.
// No dependencies, so the sandbox and the app can use it too. See doc/concept/instruments.md.

/** What a parameter of an instrument stands for. */
export type Role = 'time' | 'midi' | 'hz' | 'duration' | 'velocity'

export const roles: readonly Role[] = ['time', 'midi', 'hz', 'duration', 'velocity']

/** Roles that parameter names give, for what has no tag. */
export const inferred: Readonly<Record<string, Role>> = {
  time: 'time',
  when: 'time',
  note: 'midi',
  midi: 'midi',
  hz: 'hz',
  freq: 'hz',
  frequency: 'hz',
  dur: 'duration',
  duration: 'duration',
  velocity: 'velocity',
  vel: 'velocity',
}

/**
 * What wada-wada knows of an instrument from its JSDoc, put on the function when it
 * is declared. Outside wada-wada there is none, and names give the roles.
 */
export const TAG = Symbol.for('wada.instrument')

export interface Tagged {
  /** By position of the parameter. */
  roles: (Role | null)[]
  gate: boolean
}

/** What a played note is made of. Parts an instrument has no parameter for are left out. */
export interface Note {
  /** MIDI note number, 60 is middle C. For an instrument with a pitch, default 60. */
  note?: number
  /** 0..1 */
  velocity?: number
  /** In seconds, for an instrument that takes a duration, default 0.3. */
  duration?: number
}

export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Names of the parameters, as far as they are plain names. */
export function paramNames(fn: (...args: never[]) => unknown): string[] {
  const text = Function.prototype.toString.call(fn).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
  const bare = /^\s*(?:async\s+)?([\w$]+)\s*=>/.exec(text)
  if (bare) return [bare[1]!]
  const start = text.indexOf('(')
  if (start < 0) return []
  const parts: string[] = []
  let depth = 0
  let quote = ''
  let part = ''
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i]!
    if (quote) {
      part += c
      if (c === '\\') part += text[++i] ?? ''
      else if (c === quote) quote = ''
    } else if (`"'\``.includes(c)) {
      quote = c
      part += c
    } else if ('([{'.includes(c)) {
      depth++
      part += c
    } else if (')]}'.includes(c) && depth > 0) {
      depth--
      part += c
    } else if (c === ')' || (c === ',' && depth === 0)) {
      if (part.trim() || c === ',') parts.push(part.trim())
      part = ''
      if (c === ')') break
    } else part += c
  }
  return parts.map((p) => /^[\w$]+(?=\s*(=|$))/.exec(p.replace(/^\.\.\./, ''))?.[0] ?? '')
}

/** The role of each parameter: what wada-wada knows, or else what the names say. */
export function rolesOf(fn: (...args: never[]) => unknown): (Role | undefined)[] {
  const tagged = (fn as { [TAG]?: Tagged })[TAG]
  if (tagged) return tagged.roles.map((r) => r ?? undefined)
  return paramNames(fn).map((name) => inferred[name])
}

/**
 * The arguments to play a note with: the time where the function wants one, the note
 * in the unit it asks for, and `undefined` for what has no role, so defaults apply.
 */
export function argumentsFor<Time = number>(
  parameters: readonly (Role | null | undefined)[],
  time: Time,
  { note, velocity, duration }: Note = {},
): (Time | number | undefined)[] {
  return parameters.map((role) => {
    if (role === 'time') return time
    if (role === 'velocity') return velocity
    if (role === 'duration') return duration ?? 0.3
    if (role === 'midi') return note ?? 60
    if (role === 'hz') return midiToHz(note ?? 60)
    return undefined
  })
}
