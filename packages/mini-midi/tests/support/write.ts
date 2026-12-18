// Builds MIDI files for tests, with the same library that reads them.
import { writeMidi } from 'midi-file'

export interface EventSpec {
  tick: number
  type: 'on' | 'off' | 'tempo' | 'sig' | 'program'
  channel?: number
  note?: number
  velocity?: number
  /** microseconds per beat for `tempo`, the program number for `program` */
  value?: number
  numerator?: number
  denominator?: number
}

export interface TrackSpec {
  name?: string
  events: EventSpec[]
}

export interface FileSpec {
  format?: 0 | 1
  ticksPerBeat?: number
  tracks: TrackSpec[]
}

/** A note as a pair of events. Ticks are those of the file. */
export const note = (
  tick: number,
  length: number,
  midi: number,
  channel = 0,
  velocity = 90,
): EventSpec[] => [
  { tick, type: 'on', channel, note: midi, velocity },
  { tick: tick + length, type: 'off', channel, note: midi, velocity: 0 },
]

export function midiFile({ format = 1, ticksPerBeat = 96, tracks }: FileSpec): Uint8Array {
  const out = tracks.map((track) => {
    const events: Record<string, unknown>[] = []
    if (track.name !== undefined) events.push({ deltaTime: 0, type: 'trackName', text: track.name })
    let last = 0
    const sorted = [...track.events].sort((a, b) => a.tick - b.tick)
    for (const e of sorted) {
      const deltaTime = e.tick - last
      last = e.tick
      switch (e.type) {
        case 'on':
          events.push({
            deltaTime,
            type: 'noteOn',
            channel: e.channel ?? 0,
            noteNumber: e.note,
            velocity: e.velocity ?? 90,
          })
          break
        case 'off':
          events.push({
            deltaTime,
            type: 'noteOff',
            channel: e.channel ?? 0,
            noteNumber: e.note,
            velocity: 0,
          })
          break
        case 'tempo':
          events.push({ deltaTime, type: 'setTempo', microsecondsPerBeat: e.value })
          break
        case 'sig':
          events.push({
            deltaTime,
            type: 'timeSignature',
            numerator: e.numerator,
            denominator: e.denominator,
            metronome: 24,
            thirtyseconds: 8,
          })
          break
        case 'program':
          events.push({
            deltaTime,
            type: 'programChange',
            channel: e.channel ?? 0,
            programNumber: e.value,
          })
          break
      }
    }
    events.push({ deltaTime: 0, type: 'endOfTrack' })
    return events
  })
  const data = { header: { format, numTracks: tracks.length, ticksPerBeat }, tracks: out }
  return Uint8Array.from(writeMidi(data as never))
}
