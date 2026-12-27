// What a script loads that is not its own: a Jig (https://github.com/danja/jig-spec) with `loadJig`, and the parameters
// of a Web Audio Module. They follow a transport (`@wada-wada/transport`) and need nothing else of the runtime.
export { followWam, preloadWam, wamParam } from './wam.ts'
export type { WamEventTarget, WamParamOptions, WamTarget } from './wam.ts'
export { clamp, directory, fetchVerified, loadJig, preloadJig, rebase } from './jig.ts'
export { readTurtle } from './jig-profile.ts'
export type {
  JigGuiHost,
  JigMidiEvent,
  JigNode,
  JigOptions,
  JigParameterInfo,
  JigPort,
  JigProfile,
  JigState,
} from './jig.ts'
