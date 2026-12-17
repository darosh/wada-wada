import { hasMidi } from '../midi.ts'
import type { Workspace } from '../workspace.svelte.ts'
import { formatSections } from './format.ts'
import { stepSchemas, tools } from './schemas.ts'
import { fail, type ActionSchema, type Result } from './types.ts'

/** Changes when a tool or a result changes in a way that an agent would notice. */
export const API_VERSION = 1

/**
 * What the app is, how its files look, what can be called, and what is on or off now. The file
 * format is long: the intro comes with it, and the others by name, from the index `sections`.
 */
export function describe(
  w: Workspace,
  sections: readonly string[] = [],
): Result<{
  version: number
  /** The sections of the file format: ask for the text of one by its name. */
  sections: { name: string; title: string; chars: number }[]
  /** The intro of the file format, and the sections asked for, each under its name. */
  [format: `format${string}`]: string
  /** The tools: what can be called. */
  actions: ActionSchema[]
  /** The steps that `act` takes, each with its fields. */
  steps: typeof stepSchemas
  capabilities: { playing: boolean; midi: boolean; silentRuns: boolean }
}> {
  const asked = ['formatIntro', ...sections]
  const missing = asked.filter((name) => !formatSections.some((s) => s.name === name))
  if (missing.length)
    return fail(
      'unknown',
      `no section of the format is named ${missing.join(', ')}`,
      `the names are ${formatSections.map((s) => s.name).join(', ')}`,
    )
  return {
    ok: true,
    version: API_VERSION,
    sections: formatSections.map((s) => ({ name: s.name, title: s.title, chars: s.text.length })),
    ...Object.fromEntries(
      formatSections.filter((s) => asked.includes(s.name)).map((s) => [s.name, s.text]),
    ),
    actions: tools,
    steps: stepSchemas,
    capabilities: {
      // a run is going, whoever started it
      playing: w.session.playing,
      midi: hasMidi(),
      // a run can be made without an output where a context takes a `sinkId`
      silentRuns: 'setSinkId' in AudioContext.prototype,
    },
  }
}
