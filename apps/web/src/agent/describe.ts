import format from '../../../../FILE_FORMAT.md?raw'
import { hasMidi } from '../midi.ts'
import type { Workspace } from '../workspace.svelte.ts'
import { stepSchemas, tools } from './schemas.ts'
import type { ActionSchema, Result } from './types.ts'

/** Changes when a tool or a result changes in a way that an agent would notice. */
export const API_VERSION = 1

/** What the app is, how its files look, what can be called, and what is on or off now. */
export function describe(w: Workspace): Result<{
  version: number
  format: string
  /** The tools: what can be called. */
  actions: ActionSchema[]
  /** The steps that `act` takes, each with its fields. */
  steps: typeof stepSchemas
  capabilities: { playing: boolean; midi: boolean; silentRuns: boolean }
}> {
  return {
    ok: true,
    version: API_VERSION,
    format,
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
