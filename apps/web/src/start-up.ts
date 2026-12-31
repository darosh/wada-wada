// What the page starts from: the example or slot that the address asks for.
import { isPristine, listSlots, moveLegacy, readSlot, removeSlot, slotOfHash } from './slots.ts'

/** Puts the name of the example or slot in the address, or takes it out. */
export function address(id?: string) {
  const next = id === undefined ? '' : `#${encodeURIComponent(id)}`
  if (location.hash !== next)
    history.replaceState(null, '', `${location.pathname}${location.search}${next}`)
}

/** The example that the address asks for: `#bach`. */
export const wanted = () => decodeURIComponent(location.hash.slice(1))

export function startUp(examples: Record<string, string>, fresh: string) {
  /** The example of an address without one. */
  const home =
    ('formant' in examples ? 'formant' : undefined) ??
    Object.keys(examples).find((n) => !/^(play|seq)-/.test(n)) ??
    Object.keys(examples)[0]
  const first = (wanted() in examples ? wanted() : undefined) ?? home

  /** What tells a slot that nothing was changed in it. */
  const words = { example: (n: string) => examples[n], fresh }
  /** A script of the time before slots is a slot now. */
  const moved = moveLegacy()
  /** The slot that the address asks for: `#local-3`. */
  const wantedSlot = slotOfHash(wanted())
  const restored = wantedSlot === undefined ? undefined : readSlot(wantedSlot)
  // slots that nothing was changed in are not worth their numbers, and are not shown
  for (const n of listSlots()) {
    const found = n === wantedSlot ? undefined : readSlot(n)
    if (found && isPristine(found, words)) removeSlot(n)
  }
  /** Something to say once the page is there. */
  const hello =
    wantedSlot !== undefined && !restored
      ? `Local #${wantedSlot} is not in this browser`
      : moved !== undefined
        ? `Your last edit is kept as Local #${moved}`
        : ''
  if (wantedSlot !== undefined && !restored) address()
  return { home, first, words, wantedSlot, restored, hello }
}
