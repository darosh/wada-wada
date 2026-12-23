// Whether two pieces of plain data are the same, without making a string of each: what decides
// whether the picture of a node is drawn again.

const sameList = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false
  return true
}

const sameSet = (a: Set<unknown>, b: Set<unknown>) => {
  if (a.size !== b.size) return false
  for (const item of a) if (!b.has(item)) return false
  return true
}

const sameFields = (a: object, b: object) => {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys)
    if (!(key in b) || !sameData((a as any)[key], (b as any)[key])) return false
  return true
}

/** Numbers, text, arrays, sets and plain objects are compared by what they hold, the rest by identity. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const listed = Array.isArray(a) || ArrayBuffer.isView(a)
  if (listed) {
    const other = Array.isArray(b) || ArrayBuffer.isView(b)
    return other && Array.isArray(a) === Array.isArray(b) && sameList(a as never, b as never)
  }
  if (a instanceof Set) return b instanceof Set && sameSet(a, b)
  return Object.getPrototypeOf(a) === Object.getPrototypeOf(b) && sameFields(a, b)
}
