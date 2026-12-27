// What happens when a note is played from the page: an instrument of the code sounds, a MIDI
// output gets the bytes, a monitor, keyboard or pad shows it, and all of it is shown in the 3D view.

import { isNodeEntry, JIG_PREFIX } from '@wada-wada/graph'
import type { Session } from './session.svelte.ts'
import { createMidiOutput } from './midi.ts'
import type { createNoteLog } from './notelog.ts'

/** What of the 3D view shows the notes. */
export interface NoteView {
  hit: (node: string, notes?: number | readonly number[]) => void
  heard: (node: string, notes: readonly number[]) => void
  note: (node: string, note: number, on: boolean) => void
}

export function createNotePlayer(
  session: Session,
  noteLog: ReturnType<typeof createNoteLog>,
  view: () => NoteView | undefined,
) {
  /** What a keyboard, pad or MIDI input plays: its instruments by name, and MIDI outputs by id. */
  const routed = (sender: string) =>
    session.graph.edges
      .filter((e) => e.from === sender)
      .flatMap((e) => {
        const to = session.graph.nodes.find((n) => n.id === e.to)
        const event = to?.event
        // a plugin that takes MIDI: the cables from the code (`connectMidi`) are its own, only the block's are played here
        if (to && !event && to.midi?.in && e.inPort === 'in:note')
          return session.graph.nodes.find((n) => n.id === sender)?.event
            ? [`${JIG_PREFIX}${e.to}`]
            : []
        return event?.kind === 'instrument'
          ? [event.name]
          : event?.kind === 'midiOut' ||
              event?.kind === 'monitor' ||
              event?.kind === 'keyboard' ||
              event?.kind === 'pad'
            ? [e.to]
            : []
      })

  /** How many notes sound on a channel of a MIDI node. A short note is shown for a moment. */
  const busy = new Map<string, Map<number, number>>()
  function glow(node: string, channel: number, on: boolean) {
    const counts = busy.get(node) ?? new Map<number, number>()
    busy.set(node, counts)
    const move = () => {
      counts.set(channel, (counts.get(channel) ?? 0) + (on ? 1 : -1))
      view()?.hit(
        node,
        [...counts].filter(([, n]) => n > 0).map(([c]) => c),
      )
    }
    if (on) move()
    else setTimeout(move, 150)
  }

  /** Notes that go out as MIDI have a voice of their own, below 0, so that a release finds them. */
  const sounding = new Map<
    number,
    { node: string; note: number; through?: Promise<number | undefined>[] }
  >()
  let lastVoice = 0
  const midiOutput = createMidiOutput()

  /** The notes that are sent to keyboards and pads now, with how many senders hold each. */
  const heard = new Map<string, Map<number, number>>()
  function hear(node: string, note: number, on: boolean) {
    const counts = heard.get(node) ?? new Map<number, number>()
    heard.set(node, counts)
    counts.set(note, Math.max(0, (counts.get(note) ?? 0) + (on ? 1 : -1)))
    view()?.heard(
      node,
      [...counts].filter(([, n]) => n > 0).map(([n]) => n),
    )
  }

  /**
   * A keyboard or a pad is sent a note: it shows it, and passes it on unless it has thru off.
   * `path` is the keyboards and pads that the note went through, so that a loop in the file
   * is no endless one.
   */
  async function receive(
    name: string,
    note: number | undefined,
    velocity?: number,
    path: string[] = [],
  ) {
    const event = session.graph.nodes.find((n) => n.id === name)?.event
    if (note === undefined || path.includes(name)) return
    if (event?.kind !== 'keyboard' && event?.kind !== 'pad') return
    const voice = --lastVoice
    const through = event.thru
      ? routed(name).map((to) => playNote(to, note, velocity, [...path, name]))
      : []
    sounding.set(voice, { node: name, note, through })
    hear(name, note, true)
    noteLog.on(name, note)
    return voice
  }

  /**
   * Plays an instrument of the code, sends the note to a MIDI output or a monitor, or sends it
   * to a keyboard or a pad.
   */
  async function playNote(name: string, note?: number, velocity?: number, path: string[] = []) {
    if (name.startsWith('keyboard:') || name.startsWith('pad:'))
      return receive(name, note, velocity, path)
    if (name.startsWith(JIG_PREFIX)) {
      // a plugin of the code takes the note as MIDI, and has its own voices
      if (note === undefined) return
      const id = name.slice(JIG_PREFIX.length)
      const voice = --lastVoice
      sounding.set(voice, { node: name, note })
      noteLog.on(id, note)
      session.sendMidi(id, [0x90, note, Math.max(1, Math.round((velocity ?? 0.8) * 127))])
      return voice
    }
    if (name.startsWith('monitor:')) {
      if (note === undefined) return
      const voice = --lastVoice
      sounding.set(voice, { node: name, note })
      view()?.note(name, note, true)
      noteLog.on(name, note)
      return voice
    }
    if (!name.startsWith('midiout:')) {
      const voice = await session.play(name, { note, velocity })
      // what an instrument plays is shown on the instrument, while the voice lasts
      if (voice !== undefined && note !== undefined) {
        playing.set(voice, { node: `instrument:${name}`, note })
        noteLog.on(`instrument:${name}`, note)
      }
      return voice
    }
    const event = session.graph.nodes.find((n) => n.id === name)?.event
    if (event?.kind !== 'midiOut' || note === undefined) return
    const voice = --lastVoice
    sounding.set(voice, { node: name, note })
    glow(name, event.channel, true)
    noteLog.on(name, note)
    await midiOutput.send(event.device, [
      0x90 | (event.channel - 1),
      note,
      Math.round((velocity ?? 0.8) * 127),
    ])
    return voice
  }

  /** The notes that sound on instruments, by voice. */
  const playing = new Map<number, { node: string; note: number }>()

  function releaseNote(voice: number) {
    const found = sounding.get(voice)
    if (!found) {
      const note = playing.get(voice)
      if (note) noteLog.off(note.node, note.note)
      playing.delete(voice)
      return session.release(voice)
    }
    sounding.delete(voice)
    noteLog.off(
      found.node.startsWith(JIG_PREFIX) ? found.node.slice(JIG_PREFIX.length) : found.node,
      found.note,
    )
    if (found.through) {
      // what it passed on ends with it
      for (const to of found.through) void to.then((v) => v !== undefined && releaseNote(v))
      return hear(found.node, found.note, false)
    }
    if (found.node.startsWith(JIG_PREFIX)) {
      return session.sendMidi(found.node.slice(JIG_PREFIX.length), [0x80, found.note, 0])
    }
    if (found.node.startsWith('monitor:')) return view()?.note(found.node, found.note, false)
    const event = session.graph.nodes.find((n) => n.id === found.node)?.event
    if (event?.kind !== 'midiOut') return
    glow(found.node, event.channel, false)
    void midiOutput.send(event.device, [0x80 | (event.channel - 1), found.note, 0])
  }

  return { routed, playNote, releaseNote, glow }
}

/**
 * The notes that sequences play go on to the keyboards, pads, monitors and MIDI outputs that
 * they are connected to, at the time that they play. The instruments in their code sound by
 * themselves, so they are left out.
 */
const epoch = () => performance.timeOrigin + performance.now()

export function scheduleNotes(
  session: Session,
  noteLog: ReturnType<typeof createNoteLog>,
  player: Pick<ReturnType<typeof createNotePlayer>, 'routed' | 'playNote' | 'releaseNote'>,
) {
  const { routed, playNote, releaseNote } = player
  /** What happens at a time of `ClipNote`, and what is waiting for its time when playing stops. */
  const waiting = new Map<ReturnType<typeof setTimeout>, () => void>()
  const starting = new Set<ReturnType<typeof setTimeout>>()
  /** An end is done when playing stops, a start is dropped. */
  function later(time: number, what: () => void, ends = false) {
    const timer = setTimeout(
      () => {
        waiting.delete(timer)
        starting.delete(timer)
        what()
      },
      Math.max(0, time - epoch()),
    )
    if (ends) waiting.set(timer, what)
    else starting.add(timer)
  }
  /** Stopped: notes that began end now, and those that did not begin are dropped. */
  function flush() {
    for (const timer of starting) clearTimeout(timer)
    starting.clear()
    for (const [timer, what] of waiting) {
      clearTimeout(timer)
      waiting.delete(timer)
      what()
    }
  }
  session.onNotes = (notes) => {
    for (const { node, note, at, length, instrument } of notes) {
      // a note ends a little before the next of its slot begins, so that the same note twice
      // in a row is two notes, and not one that never ends
      const end = at + length - Math.min(30, length * 0.2)
      // the MIDI scope of the sequence, and of the instrument it plays, shows the note
      const shown = [node, ...(instrument ? [`instrument:${instrument}`] : [])]
      later(at, () => {
        for (const id of shown) noteLog.on(id, note)
        later(
          end,
          () => {
            for (const id of shown) noteLog.off(id, note)
          },
          true,
        )
      })
      for (const to of routed(node).filter(isNodeEntry))
        later(at, () => {
          // the voice is there when the note ends, or never, and a failure is no stuck note
          const started = playNote(to, note).catch(() => undefined)
          later(
            end,
            () => void started.then((voice) => voice !== undefined && releaseNote(voice)),
            true,
          )
        })
    }
  }

  // What a plugin sends as MIDI goes on to what it is connected to in the block: a note on plays them, and the note off ends it.
  // The plugins that it is connected to in the code get it from the plugin itself.
  const held = new Map<string, Promise<number | undefined>>()
  session.onMidi = (messages) => {
    for (const { node, at, bytes } of messages) {
      const [status = 0, note = 0, velocity = 0] = bytes
      const kind = status & 0xf0
      if (kind !== 0x90 && kind !== 0x80) continue
      const on = kind === 0x90 && velocity > 0
      const channel = status & 0x0f
      for (const to of routed(node)) {
        const key = `${node}|${to}|${channel}|${note}`
        if (on)
          later(at, () => {
            held.set(
              key,
              playNote(to, note, velocity / 127).catch(() => undefined),
            )
            noteLog.on(node, note)
          })
        else
          later(
            at,
            () => {
              const started = held.get(key)
              held.delete(key)
              noteLog.off(node, note)
              void started?.then((voice) => voice !== undefined && releaseNote(voice))
            },
            true,
          )
      }
    }
  }

  return { flush }
}
