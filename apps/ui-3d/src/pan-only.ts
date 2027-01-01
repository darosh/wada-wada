// Mod held down: the pointer only moves the camera, wherever it is, over a node or not.

const mac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform)

/** What a pointer event says of the keys. */
interface Keys {
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/**
 * Mod (⌘ on a Mac, Ctrl elsewhere) without Shift: a press is a drag of the camera, for the dense
 * patches that have no free cell to start it, and while recording, where the nodes stay at hand
 * otherwise. With Shift it is still the selection of a group. Ctrl on a Mac is a right click.
 */
export const panOnly = (event: Keys) =>
  !event.shiftKey && (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
