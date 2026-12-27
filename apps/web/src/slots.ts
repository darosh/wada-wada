// The scripts the user edited, kept in the browser as numbered slots: Local #1, Local #2, …
// Each slot is a key of its own, so one that is too big to keep does not take the others with it.

/** More slots than this are kept, but the user is told to delete some. */
export const SLOT_LIMIT = 100

/** Where a slot began: an example that was edited, a new file, or a file that was opened. */
export type Origin = { example: string } | 'new' | 'file'

export interface Slot {
  code: string
  filename: string
  origin: Origin
}

const PREFIX = 'wada-wada:local:'
/** The single script that was kept before there were slots. */
const LEGACY = 'wada-wada:script'

/** The address of a slot: `#local-3`. */
export const slotHash = (n: number) => `local-${n}`

/** The number in an address like `local-3`, or none. */
export function slotOfHash(hash: string): number | undefined {
  const found = /^local-([1-9]\d*)$/.exec(hash)
  return found ? Number(found[1]) : undefined
}

const keyOf = (n: number) => `${PREFIX}${n}`

function isOrigin(value: unknown): value is Origin {
  if (value === 'new' || value === 'file') return true
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as { example?: unknown }).example === 'string'
  )
}

/** The numbers of the slots that are kept, the lowest first. Never throws: storage may be off. */
export function listSlots(): number[] {
  try {
    const numbers: number[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(PREFIX)) continue
      const n = Number(key.slice(PREFIX.length))
      if (Number.isInteger(n) && n > 0) numbers.push(n)
    }
    return numbers.toSorted((a, b) => a - b)
  } catch {
    return []
  }
}

/** What a slot keeps, as far as it is of the right kind. */
export function readSlot(n: number): Slot | undefined {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(keyOf(n)) ?? 'null')
    if (!found || typeof found !== 'object') return undefined
    const { code, filename, origin } = found as Record<string, unknown>
    if (typeof code !== 'string' || typeof filename !== 'string') return undefined
    return { code, filename, origin: isOrigin(origin) ? origin : 'file' }
  } catch {
    return undefined
  }
}

/** False when the browser would not keep it: it is full, or not allowed. */
export function writeSlot(n: number, slot: Slot): boolean {
  try {
    localStorage.setItem(keyOf(n), JSON.stringify(slot))
    return true
  } catch {
    return false
  }
}

export function removeSlot(n: number) {
  try {
    localStorage.removeItem(keyOf(n))
  } catch {
    // nothing to do: it is as good as kept
  }
}

/** The number for a new slot: above all that are kept, so an address never means another script. */
export const nextSlot = () => Math.max(0, ...listSlots()) + 1

/**
 * The script of the time before slots becomes a slot of its own, and is no longer kept apart.
 * Gives its number, or none when there was nothing to move.
 */
export function moveLegacy(): number | undefined {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(LEGACY) ?? 'null')
    localStorage.removeItem(LEGACY)
    if (!found || typeof found !== 'object') return undefined
    const { code, filename } = found as Record<string, unknown>
    if (typeof code !== 'string' || typeof filename !== 'string') return undefined
    const n = nextSlot()
    return writeSlot(n, { code, filename, origin: 'file' }) ? n : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether a slot still has the text it began with, so there is nothing in it that is worth a
 * number. A file that was opened is always worth it: it was brought in on purpose.
 */
export function isPristine(
  slot: Slot,
  text: { example(name: string): string | undefined; fresh: string },
) {
  if (slot.origin === 'file') return false
  if (slot.origin === 'new') return slot.code === text.fresh
  return slot.code === text.example(slot.origin.example)
}
