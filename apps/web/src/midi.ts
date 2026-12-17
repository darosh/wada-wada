// Notes from MIDI devices: the bytes of a message as what they mean for a MIDI node.

export type MidiEvent =
  | { type: 'on'; channel: number; note: number; velocity: number }
  | { type: 'off'; channel: number; note: number }
  /** All notes off, or all sound off: what a device sends when it stops. */
  | { type: 'silence'; channel: number }

/** The meaning of one message, or nothing for those that are of no use yet. `channel` is 1 to 16. */
export function parseMidi(data: ArrayLike<number>): MidiEvent | undefined {
  const [status = 0, first = 0, second = 0] = Array.from(data)
  if (status < 0x80 || status >= 0xf0) return
  const channel = (status & 0x0f) + 1
  switch (status & 0xf0) {
    case 0x90:
      // a note on with no velocity is how many devices say a note off
      return second > 0
        ? { type: 'on', channel, note: first, velocity: second / 127 }
        : { type: 'off', channel, note: first }
    case 0x80:
      return { type: 'off', channel, note: first }
    case 0xb0:
      // controllers 120 and 123 end what sounds. The others are for later.
      return first === 120 || first === 123 ? { type: 'silence', channel } : undefined
  }
}

/** Whether a MIDI node takes notes of this channel. 0 is for every channel. */
export const listens = (wanted: number, channel: number) => !wanted || wanted === channel

/** Whether this browser can read MIDI. Safari and so every browser of an iPad can not. */
export const hasMidi = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator

/** The names of MIDI devices, without those that are twice. */
export const deviceNames = (ports: MIDIInputMap | MIDIOutputMap) => [
  ...new Set([...ports.values()].map((p) => p.name ?? '').filter(Boolean)),
]

/**
 * Sends to the outputs of the computer. The access is asked for with the first note, which
 * is when a MIDI output plays, and not before.
 */
export function createMidiOutput() {
  let access: Promise<MIDIAccess | undefined> | undefined
  const open = () =>
    (access ??= hasMidi()
      ? navigator.requestMIDIAccess().catch(() => undefined)
      : Promise.resolve(undefined))
  return {
    /** One message to the devices of this name, or to all of them for an empty name. */
    async send(device: string, bytes: number[]) {
      for (const port of (await open())?.outputs.values() ?? [])
        if (!device || port.name === device) port.send(bytes)
    },
  }
}
