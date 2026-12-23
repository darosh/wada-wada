/** The buttons of the hud that give way when the left of the screen needs the room, first to go first. */
export const SACRIFICE = ['remove', 'add', 'bypass', 'solo', 'mute'] as const
export type Sacrificed = (typeof SACRIFICE)[number]

const BUTTON = 48
const GAP = 8
const EDGE = 12

/** How wide `count` buttons are, with the margin at the right of the screen. */
export function hudWidth(count: number): number {
  return EDGE + count * (BUTTON + GAP) - GAP
}

/**
 * The buttons that stay when `room` pixels are free for the hud: the menu and run are always
 * there, the rest go in the order of `SACRIFICE` as the room runs out. The `scopes` keep their
 * width as long as buttons can go, so they are the last to give way.
 */
export function hudFit(room: number, selected: boolean, scopes = 0): Set<Sacrificed> {
  const kept = new Set<Sacrificed>(selected ? SACRIFICE : SACRIFICE.filter((b) => b !== 'remove'))
  for (const b of SACRIFICE) {
    if (hudWidth(2 + kept.size) + (scopes ? scopes + SCOPE_CLEAR : 0) <= room) break
    kept.delete(b)
  }
  return kept
}

/** Pixels that stay free between the pictures and the buttons, or the frame rate. */
export const SCOPE_CLEAR = 48
/** The stereometer and the loudness are squares as high as the others. */
export const SCOPE_WIDTH = {
  history: 160,
  wave: 160,
  spectrum: 160,
  stereo: 48,
  loudness: 48,
  midi: 160,
}

/** How wide the pictures that are shown are, side by side. */
export function scopesWidth(show: Record<keyof typeof SCOPE_WIDTH, boolean>): number {
  return (Object.keys(SCOPE_WIDTH) as (keyof typeof SCOPE_WIDTH)[]).reduce(
    (sum, part) => sum + (show[part] ? SCOPE_WIDTH[part] : 0),
    0,
  )
}
