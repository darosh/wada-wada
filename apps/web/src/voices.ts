// The notes that are held: each key with the voices to release when it is let go.

const VELOCITY = 0.8

export function createVoices(
  /** Resolves to a voice for a note that lasts until it is released. */
  play: (name: string, note: number, velocity: number) => Promise<number | undefined>,
  release: (voice: number) => void,
) {
  const held = new Map<string, Promise<number | undefined>[]>()
  function up(key: string) {
    // a key may be let go before the voice is there
    for (const voice of held.get(key) ?? []) void voice.then((v) => v !== undefined && release(v))
    held.delete(key)
  }
  return {
    /** Plays these instruments, unless the key is already down. */
    down(key: string, names: readonly string[], note: number) {
      if (!held.has(key) && names.length)
        held.set(
          key,
          names.map((name) => play(name, note, VELOCITY)),
        )
    },
    up,
    all() {
      for (const key of held.keys()) up(key)
    },
  }
}
