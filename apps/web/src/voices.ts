// The notes that are held: each key with the voices to release when it is let go.

const VELOCITY = 0.8

export function createVoices(
  /** Resolves to a voice for a note that lasts until it is released. */
  play: (name: string, note: number, velocity: number) => Promise<number | undefined>,
  release: (voice: number) => void,
) {
  const held = new Map<string, Promise<number | undefined>[]>()
  /** Whether Shift holds the notes: a key let go then keeps sounding. */
  let sustained = false
  /** The keys that are let go, but sound until Shift is. */
  const kept = new Set<string>()
  function end(key: string) {
    // a key may be let go before the voice is there
    for (const voice of held.get(key) ?? []) void voice.then((v) => v !== undefined && release(v))
    held.delete(key)
    kept.delete(key)
  }
  function up(key: string) {
    if (sustained && held.has(key)) kept.add(key)
    else end(key)
  }
  return {
    /** Plays these instruments, unless the key is already down. */
    down(key: string, names: readonly string[], note: number, velocity = VELOCITY) {
      // struck again while it is held by Shift: it starts anew
      if (kept.has(key)) end(key)
      if (!held.has(key) && names.length)
        held.set(
          key,
          names.map((name) => play(name, note, velocity)),
        )
    },
    up,
    /** Shift down holds the notes that are let go, and Shift up lets them end. */
    sustain(on: boolean) {
      sustained = on
      if (!on) for (const key of kept) end(key)
    },
    all() {
      sustained = false
      for (const key of held.keys()) end(key)
    },
  }
}

/** Shift or Caps Lock holds the notes. */
export const holds = (event: KeyboardEvent) => event.shiftKey || event.getModifierState('CapsLock')
