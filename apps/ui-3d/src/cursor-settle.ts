// A press that changed a value is followed by the code being written and run again, while the
// values it locks are not known: the cursor stays as it was until the updates have stopped for
// a moment, instead of passing over states that are not so.

export function createSettle(delay: number, done: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Ends the wait, if there is one. */
  const now = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    done()
  }
  /** Starts to wait, or waits on if it does already. */
  const wait = () => {
    clearTimeout(timer)
    timer = setTimeout(now, delay)
  }
  return {
    wait,
    now,
    /** Something of the edit came in: the end of the wait is put off. */
    bump: () => timer !== undefined && wait(),
  }
}

/** What the view gives to the cursor that waits for an edit. */
interface Letting<T> {
  recording(): boolean
  track(event: PointerEvent): void
  under(event: PointerEvent): T
  /** Whether a press on this could have changed a value. */
  edits(target: T): boolean
  /** The cursor as it is now for what is under the pointer. */
  show(target?: T): void
}

/** The pointer is let go: the cursor waits for the edit of a press, or is that of what is under it. */
export function createLetGo<T>(delay: number, on: Letting<T>) {
  const settle = createSettle(delay, () => !on.recording() && on.show())
  return {
    settle,
    letGo: (event: PointerEvent) => {
      if (on.recording()) return
      on.track(event)
      const target = on.under(event)
      if (on.edits(target)) settle.wait()
      else on.show(target)
    },
  }
}
