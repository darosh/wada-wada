// Library that user code can import: patterns and scheduling.
export { Clip, Clock, GRID } from './clock.ts'
export type { ClipOptions, ClipState, ClockOptions, Onset, TimeSource } from './clock.ts'
export { clip, pattern, play, playEvent, sourceText } from './play.ts'
export type { Event, Instrument, PlayOptions, Source } from './play.ts'
export { argumentsFor, midiToHz, rolesOf } from './roles.ts'
export type { Note, Role } from './roles.ts'
export { wamParam } from './wam.ts'
export type { WamParamOptions, WamTarget } from './wam.ts'
