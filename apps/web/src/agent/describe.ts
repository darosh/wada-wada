import { hasMidi } from '../midi.ts'
import type { Workspace } from '../workspace.svelte.ts'
import { stepSchemas, tools } from './schemas.ts'
import type { ActionSchema, Result } from './types.ts'

/** Changes when a tool or a result changes in a way that an agent would notice. */
export const API_VERSION = 2

/** Where the file format is to be read: the document of the repository, not a text in every answer. */
const FORMAT_URL = 'https://raw.githubusercontent.com/darosh/wada-wada/main/FILE_FORMAT.md'

/** Where the mini-notation of `play()` is told. */
const PATTERNS_URL =
  'https://raw.githubusercontent.com/darosh/wada-wada/main/packages/runtime/README.md'

/** What the app is, where its file format is told, what can be called, and what is on or off now. */
export function describe(w: Workspace): Result<{
  version: number
  /** The address of the file format, a text of Markdown: read it first. */
  formatUrl: string
  /** How to read it. */
  formatHint: string
  /** The address of the text that tells mini-notation, the patterns of `play()`: `Mini-notation`. */
  patternsUrl: string
  /** The tools: what can be called. */
  actions: ActionSchema[]
  /** The steps that `act` takes, each with its fields. */
  steps: typeof stepSchemas
  capabilities: { playing: boolean; midi: boolean; silentRuns: boolean }
}> {
  return {
    ok: true,
    version: API_VERSION,
    formatUrl: FORMAT_URL,
    patternsUrl: PATTERNS_URL,
    formatHint:
      'Read it with a tool of yours that fetches an address by itself, such as a shell (curl) or a fetch tool, if you have one that can reach it: a browser tool that returns page text may block text with = or ? in it. Else use fetch() in the page. The user may have given it with the task.',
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
