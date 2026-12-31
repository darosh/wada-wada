// Library that user code can import: patterns and scheduling.
export { Clip, Clock, GRID } from './clock.ts'
export type { ClipOptions, ClipState, ClockOptions, Onset, TimeSource } from './clock.ts'
export { clip, pattern, play, playEvent, sourceText } from './play.ts'
export type { Event, Instrument, PlayOptions, Source } from './play.ts'
export { download, recorder, Take, wavOf } from './record.ts'
export type { Recorder, Sink, Taken, TakeOptions } from './record.ts'
export { argumentsFor, midiToHz, rolesOf } from './roles.ts'
export type { Note, Role } from './roles.ts'
export { createTransport } from '@wada-wada/transport'
export type {
  Transport,
  TransportEvent,
  TransportLoop,
  TransportOptions,
  TransportPosition,
  TransportQuantize,
  TransportSignature,
  TransportState,
} from '@wada-wada/transport'
