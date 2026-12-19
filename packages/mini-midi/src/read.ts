// Reads a MIDI file into clips of notes, one per (track, channel). Ticks are those of the file.
import { parseMidi } from 'midi-file'

export class MidiError extends Error {}

export interface RawNote {
  start: number
  end: number
  midi: number
}

export interface RawClip {
  track: number
  /** 0 to 15: what a device calls channel 1 to 16. */
  channel: number
  name: string
  program?: number
  notes: RawNote[]
}

export interface MidiData {
  format: 0 | 1 | 2
  ticksPerBeat: number
  trackCount: number
  tempos: { tick: number; microsecondsPerBeat: number }[]
  signatures: { tick: number; numerator: number; denominator: number }[]
  clips: RawClip[]
}

export const MAX_BYTES = 2 * 1024 * 1024

/** Whether the bytes begin like a standard MIDI file: `MThd`. */
const looksLikeMidi = (bytes: Uint8Array) =>
  bytes.length >= 14 &&
  bytes[0] === 0x4d &&
  bytes[1] === 0x54 &&
  bytes[2] === 0x68 &&
  bytes[3] === 0x64

/** The parser is lenient with a file that is cut short: every chunk has to end inside the bytes. */
function checkChunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0
  let tracks = 0
  while (at < bytes.length) {
    if (at + 8 > bytes.length) throw new MidiError('damaged MIDI file: a chunk header is cut short')
    const type = String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!)
    const length = view.getUint32(at + 4)
    if (at + 8 + length > bytes.length)
      throw new MidiError(`damaged MIDI file: the ${type} chunk at byte ${at} is cut short`)
    if (type === 'MTrk') tracks++
    at += 8 + length
  }
  if (tracks === 0) throw new MidiError('damaged MIDI file: it has no tracks')
}

function parseOrThrow(bytes: Uint8Array) {
  try {
    return parseMidi(bytes)
  } catch (error) {
    throw new MidiError(
      `damaged MIDI file: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

export function readMidi(bytes: Uint8Array): MidiData {
  if (bytes.length > MAX_BYTES) throw new MidiError('file is larger than 2 MB')
  if (!looksLikeMidi(bytes)) throw new MidiError('not a MIDI file: it does not begin with MThd')
  checkChunks(bytes)
  const parsed = parseOrThrow(bytes)
  const { header } = parsed
  if (!header.ticksPerBeat)
    throw new MidiError('not a MIDI file: time is in SMPTE frames, which this does not read')

  const tempos: MidiData['tempos'] = []
  const signatures: MidiData['signatures'] = []
  const clips = new Map<string, RawClip>()

  for (const [track, events] of parsed.tracks.entries()) {
    let tick = 0
    let trackName = ''
    const programs = new Map<number, number>()
    const open = new Map<string, { start: number }>()
    const clipOf = (channel: number) => {
      const key = `${track}:${channel}`
      let clip = clips.get(key)
      if (!clip) {
        clip = { track, channel, name: trackName, notes: [] }
        clips.set(key, clip)
      }
      return clip
    }
    const close = (channel: number, midi: number, end: number) => {
      const key = `${channel}:${midi}`
      const found = open.get(key)
      if (!found) return
      open.delete(key)
      clipOf(channel).notes.push({ start: found.start, end: Math.max(end, found.start), midi })
    }
    for (const event of events) {
      tick += event.deltaTime
      switch (event.type) {
        case 'trackName':
          trackName = event.text
          break
        case 'setTempo':
          tempos.push({ tick, microsecondsPerBeat: event.microsecondsPerBeat })
          break
        case 'timeSignature':
          signatures.push({ tick, numerator: event.numerator, denominator: event.denominator })
          break
        case 'programChange':
          if (!programs.has(event.channel)) programs.set(event.channel, event.programNumber)
          break
        case 'noteOn':
          if (event.velocity === 0) close(event.channel, event.noteNumber, tick)
          else {
            // the same pitch struck again while it is held: the first one ends here
            close(event.channel, event.noteNumber, tick)
            open.set(`${event.channel}:${event.noteNumber}`, { start: tick })
          }
          break
        case 'noteOff':
          close(event.channel, event.noteNumber, tick)
          break
        case 'endOfTrack':
          break
      }
    }
    // notes still held end with the track
    for (const key of open.keys()) {
      const [channel, midi] = key.split(':').map(Number) as [number, number]
      close(channel, midi, tick)
    }
    for (const clip of clips.values()) {
      if (clip.track !== track) continue
      clip.name = trackName
      const program = programs.get(clip.channel)
      if (program !== undefined) clip.program = program
    }
  }

  const found = [...clips.values()].filter((clip) => clip.notes.length > 0)
  for (const clip of found) clip.notes.sort((a, b) => a.start - b.start || a.midi - b.midi)
  return {
    format: header.format as 0 | 1 | 2,
    ticksPerBeat: header.ticksPerBeat,
    trackCount: parsed.tracks.length,
    tempos,
    signatures,
    clips: found,
  }
}
