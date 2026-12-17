import format from '../../../../FILE_FORMAT.md?raw'
import { hasMidi } from '../midi.ts'
import type { Workspace } from '../workspace.svelte.ts'
import { tools } from './schemas.ts'
import type { ActionSchema, Result } from './types.ts'

/** Changes when a tool or a result changes in a way that an agent would notice. */
export const API_VERSION = 1

/** What the app is, how its files look, what can be called, and what is on or off now. */
export function describe(w: Workspace): Result<{
  version: number
  format: string
  actions: ActionSchema[]
  capabilities: { audio: boolean; midi: boolean; silentRuns: boolean }
}> {
  return {
    ok: true,
    version: API_VERSION,
    format,
    actions: tools,
    capabilities: {
      audio: w.session.playing,
      midi: hasMidi(),
      // a run can be made without an output where a context takes a `sinkId`
      silentRuns: 'setSinkId' in AudioContext.prototype,
    },
  }
}
