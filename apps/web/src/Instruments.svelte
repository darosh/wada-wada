<script lang="ts">
  // The computer keyboard plays instruments, but has no widget: the cards of the graph show them.
  import type { Instrument } from '@wada-wada/graph'
  import { createVoices } from './voices.ts'

  interface Props {
    instruments: readonly Instrument[]
    /** Off while nothing is playing. */
    enabled: boolean
    /** Resolves to a voice for a note that lasts until it is released. */
    play: (name: string, note?: number, velocity?: number) => Promise<number | undefined>
    release: (voice: number) => void
    /** Instruments that the selected keyboards of the graph are connected to. */
    routed: readonly string[]
    /** The keys to show as held on the selected keyboards. */
    lit: (notes: readonly number[]) => void
  }
  let { instruments, enabled, play, release, routed, lit }: Props = $props()

  // the computer keyboard plays from C4: a row of white keys with the black ones above
  const typed = Object.fromEntries(
    'a w s e d f t g y h u j k o l'.split(' ').map((key, i) => [key, 60 + i]),
  )

  /** The selected keyboards decide: with none selected, the keys play nothing. */
  const targets = $derived(instruments.filter((i) => routed.includes(i.name)))
  const names = $derived(targets.map((t) => t.name).join())

  const voices = createVoices(
    (name, note, velocity) => play(name, note, velocity),
    (voice) => release(voice),
  )

  /** The keys that are down, with their notes. */
  const held: { key: string; note: number }[] = []
  const show = () => lit(held.map((h) => h.note))

  function onkeydown(event: KeyboardEvent) {
    const note = typed[event.key]
    if (note === undefined || event.repeat || event.metaKey || event.ctrlKey) return
    if (!enabled || !targets.length) return
    // the code editor and other fields keep their keys
    if (
      (event.target as HTMLElement).closest(
        'input, select, textarea, [contenteditable], .monaco-editor',
      )
    )
      return
    held.push({ key: event.key, note })
    show()
    voices.down(
      event.key,
      targets.map((target) => target.name),
      note,
    )
  }
  function onkeyup(event: KeyboardEvent) {
    voices.up(event.key)
    const at = held.findIndex((h) => h.key === event.key)
    if (at >= 0) held.splice(at, 1)
    show()
  }
  function releaseAll() {
    voices.all()
    held.length = 0
    show()
  }
  // a note that is held ends when the keys play something else, or nothing
  $effect(() => {
    void names
    releaseAll()
  })
</script>

<svelte:window {onkeydown} {onkeyup} onblur={releaseAll} />
