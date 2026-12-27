/**
 * A value that holds its last one for `ms` when what it follows changes and the new one has none
 * yet, so that what shows it does not go and come back. The change is seen as the value is read,
 * and not in an effect after it: that would be one render too late.
 */
export function holdLast<T>(
  key: () => unknown,
  /** Nothing when it has not come yet, and `null` when none is wanted. */
  fresh: () => T | undefined | null,
  ms: number,
) {
  let last: T | undefined
  let seen: unknown
  let since = -Infinity
  /** Read to be told when the time is up. */
  let tick = $state(0)
  return {
    get value() {
      const k = key()
      if (k !== seen) {
        seen = k
        since = performance.now()
        setTimeout(() => tick++, ms + 1)
      }
      const now = fresh()
      if (now) return (last = now)
      if (now === null) last = undefined
      // `tick` is only read, so that the time being up makes it read again
      return tick >= 0 && performance.now() - since < ms ? last : undefined
    },
  }
}

/** The cursor is gone from the page while `gone` is true. */
export function cursorless(gone: () => boolean) {
  $effect(() => {
    document.documentElement.toggleAttribute('data-cursorless', gone())
    return () => document.documentElement.removeAttribute('data-cursorless')
  })
}

/** The tooltips go with the buttons while `idle` is true: the user has done nothing for a while. */
export function idleMark(idle: () => boolean) {
  $effect(() => {
    document.documentElement.toggleAttribute('data-idle', idle())
    return () => document.documentElement.removeAttribute('data-idle')
  })
}

/** Where the strip of scopes is on the page, in client pixels, for what is tied to it. */
export const scopePlace = $state<{ rect?: { x: number; y: number; width: number } }>({})
