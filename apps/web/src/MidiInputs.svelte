<script lang="ts">
  // MIDI devices play instruments, but have no widget: the MIDI nodes of the graph show them.
  // Unlike the computer keyboard, this does not depend on what is selected.
  import { hasMidi, listens, parseMidi } from './midi.ts'
  import { createVoices } from './voices.ts'

  interface Props {
    /** Off while nothing is playing. */
    enabled: boolean
    /** Resolves to a voice for a note that lasts until it is released. */
    play: (name: string, note?: number, velocity?: number) => Promise<number | undefined>
    release: (voice: number) => void
    /** The MIDI nodes of the graph, each with its channel (0 for all), its device (empty for all) and the instruments it is connected to. */
    /** A note starts or ends on a channel of a MIDI node: for the node to show it. */
    glow: (node: string, channel: number, on: boolean) => void
    /** A note starts or ends on a MIDI node, for the roll. */
    heard: (node: string, note: number, on: boolean) => void
    inputs: readonly { id: string; channel: number; device: string; names: readonly string[] }[]
  }
  let { enabled, play, release, glow, heard, inputs }: Props = $props()

  const route = $derived(
    inputs.map((i) => `${i.id}@${i.channel}/${i.device}>${i.names.join()}`).join('|'),
  )

  const voices = createVoices(
    (name, note, velocity) => play(name, note, velocity),
    (voice) => release(voice),
  )

  /** The keys that are down, to end them on silence. */
  const held = new Map<string, { id: string; channel: number; note: number }>()
  /** One key for a note of a device on a channel, so that two devices do not end each other's notes. */
  const keyOf = (id: string, port: string, channel: number, note?: number) =>
    `${id}:${port}:${channel}:${note ?? ''}`

  function onmessage(port: string, { data }: { data: Uint8Array | null }) {
    const event = data && parseMidi(data)
    if (!event || !enabled) return
    // a node that plays nothing yet still shows what it hears
    for (const { id, channel, device, names } of inputs) {
      if (!listens(channel, event.channel) || (device && device !== port)) continue
      if (event.type === 'silence') {
        const start = keyOf(id, port, event.channel)
        for (const key of [...held.keys()].filter((k) => k.startsWith(start))) {
          voices.up(key)
          const note = held.get(key)?.note
          held.delete(key)
          glow(id, event.channel, false)
          if (note !== undefined) heard(id, note, false)
        }
      } else {
        const key = keyOf(id, port, event.channel, event.note)
        if (event.type === 'on') {
          if (!held.has(key)) {
            glow(id, event.channel, true)
            heard(id, event.note, true)
          }
          held.set(key, { id, channel: event.channel, note: event.note })
          voices.down(key, names, event.note, event.velocity)
        } else {
          if (held.delete(key)) {
            glow(id, event.channel, false)
            heard(id, event.note, false)
          }
          voices.up(key)
        }
      }
    }
  }

  function releaseAll() {
    voices.all()
    for (const { id, channel, note } of held.values()) {
      glow(id, channel, false)
      heard(id, note, false)
    }
    held.clear()
  }

  // The access is asked for when a MIDI node plays: it makes the browser ask the user.
  const wanted = $derived(enabled && inputs.length > 0 && hasMidi())

  $effect(() => {
    if (!wanted) return
    let access: MIDIAccess | undefined
    let gone = false
    const listen = () => {
      for (const input of access?.inputs.values() ?? [])
        input.onmidimessage = (event) => onmessage(input.name ?? '', event)
    }
    const changed = (event: Event) => {
      // a device that goes away would leave its notes sounding
      if ((event as MIDIConnectionEvent).port?.state === 'disconnected') releaseAll()
      listen()
    }
    navigator.requestMIDIAccess().then(
      (found) => {
        if (gone) return
        access = found
        access.addEventListener('statechange', changed)
        listen()
      },
      // refused by the user, or by the browser: the node stays, and plays nothing
      () => {},
    )
    return () => {
      gone = true
      access?.removeEventListener('statechange', changed)
      for (const input of access?.inputs.values() ?? []) input.onmidimessage = null
      releaseAll()
    }
  })

  // a note that is held ends when the cables change
  $effect(() => {
    void route
    releaseAll()
  })
</script>
