<script lang="ts">
  // The computer keyboard plays instruments, but has no widget: the cards of the graph show them.
  import { createVoices, holds } from './voices.ts'

  interface Props {
    /** Off while nothing is playing. */
    enabled: boolean
    /** Resolves to a voice for a note that lasts until it is released. */
    play: (name: string, note?: number, velocity?: number) => Promise<number | undefined>
    release: (voice: number) => void
    /** The selected keyboards of the graph, each with the instruments it is connected to. */
    keyboards: readonly { id: string; names: readonly string[] }[]
    /** The keys to show as held on a keyboard. */
    lit: (keyboard: string, notes: readonly number[]) => void
    /** A note of a keyboard starts or ends, for the roll. */
    heard?: (keyboard: string, note: number, on: boolean) => void
  }
  let { enabled, play, release, keyboards, lit, heard = () => {} }: Props = $props()

  // the computer keyboard plays from C4: a row of white keys with the black ones above
  const typed = Object.fromEntries(
    'a w s e d f t g y h u j k o l'.split(' ').map((key, i) => [key, 60 + i]),
  )

  /** The selected keyboards decide: with none selected, the keys play nothing. */
  const targets = $derived(keyboards.filter((k) => k.names.length))
  const route = $derived(targets.map((t) => `${t.id}>${t.names.join()}`).join('|'))

  const voices = createVoices(
    (name, note, velocity) => play(name, note, velocity),
    (voice) => release(voice),
  )

  /** The octave shift of each keyboard: only here, not in the script. */
  const octaves = new Map<string, number>()
  const OCTAVES = 4

  /** The keys that are down, with their notes on each keyboard. */
  const held: { key: string; keyboard: string; note: number }[] = []
  const show = () => {
    for (const { id } of keyboards)
      lit(
        id,
        held.filter((h) => h.keyboard === id).map((h) => h.note),
      )
  }

  function onkeydown(event: KeyboardEvent) {
    voices.sustain(holds(event))
    // with Shift held the key is a capital
    const key = event.key.toLowerCase()
    const shift = key === 'z' ? -1 : key === 'x' ? 1 : 0
    const note = typed[key]
    if ((note === undefined && !shift) || event.repeat || event.metaKey || event.ctrlKey) return
    if (!enabled || !targets.length) return
    // the code editor and other fields keep their keys
    if (
      (event.target as HTMLElement).closest(
        'input, select, textarea, [contenteditable], .monaco-editor',
      )
    )
      return
    if (shift) {
      for (const { id } of targets)
        octaves.set(id, Math.max(-OCTAVES, Math.min(OCTAVES, (octaves.get(id) ?? 0) + shift)))
      return
    }
    if (note === undefined) return
    for (const { id, names } of targets) {
      const at = note + 12 * (octaves.get(id) ?? 0)
      if (at < 0 || at > 127) continue
      held.push({ key, keyboard: id, note: at })
      heard(id, at, true)
      voices.down(`${id}:${key}`, names, at)
    }
    show()
  }
  function onkeyup(event: KeyboardEvent) {
    voices.sustain(holds(event))
    const key = event.key.toLowerCase()
    for (const h of held.filter((h) => h.key === key)) {
      voices.up(`${h.keyboard}:${h.key}`)
      heard(h.keyboard, h.note, false)
    }
    for (let i = held.length - 1; i >= 0; i--) if (held[i].key === key) held.splice(i, 1)
    show()
  }
  function releaseAll() {
    voices.all()
    for (const h of held) heard(h.keyboard, h.note, false)
    held.length = 0
    show()
  }
  // a note that is held ends when the keys play something else, or nothing
  $effect(() => {
    void route
    releaseAll()
  })
</script>

<svelte:window {onkeydown} {onkeyup} onblur={releaseAll} />
