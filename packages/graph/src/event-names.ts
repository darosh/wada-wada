// What the edits of events call things: ids, names and what a sender plays.
import { instrumentId } from './events.ts'
import type { Instrument } from './instruments.ts'
import { isNodeEntry, type MetaKeyboard } from './meta.ts'

/** A keyboard that plays these, with nothing written for none. */
const playing = (instruments: string[]) => (instruments.length ? { instruments } : {})

/** A keyboard with other instruments, and the rest of it as it was. */
export function replaying(keyboard: MetaKeyboard, instruments: string[]): MetaKeyboard {
  const { instruments: _, instrument: __, ...rest } = keyboard
  return { ...rest, ...playing(instruments) }
}

export const nameOf = (id: string) => id.slice(id.indexOf(':') + 1)

/** What a sender has in its list for what it plays: an instrument by name, a MIDI output by id. */
export const entryOf = (id: string) => (isNodeEntry(id) ? id : nameOf(id))

export const instrumentOf = (instruments: Instrument[], id: string) =>
  instruments.find((i) => instrumentId(i.name) === id)
