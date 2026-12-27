// The state of a plugin is whatever its processor answers to `stateRequest`: a structured-cloneable value, in practice bytes (a
// `jig:asset` it holds, the state of its module). The code of a document is text, so that is written as JSON, with the bytes as
// base64 where they are: `{ "$bytes": "…" }`. `decodeState` makes them again, as the `ArrayBuffer` that the processor gave.

const BYTES = '$bytes'

const base64 = (bytes: Uint8Array) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** The state as plain data: JSON, which a document can hold. */
export function encodeState(value: unknown): unknown {
  if (value instanceof ArrayBuffer) return { [BYTES]: base64(new Uint8Array(value)) }
  if (ArrayBuffer.isView(value))
    return { [BYTES]: base64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) }
  if (Array.isArray(value)) return value.map(encodeState)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeState(v)]))
  return value
}

/** What `encodeState` wrote, as the processor had it. */
export function decodeState(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeState)
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
    const text = (value as Record<string, unknown>)[BYTES]
    if (entries.length === 1 && typeof text === 'string') {
      const raw = atob(text)
      const bytes = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
      return bytes.buffer
    }
    return Object.fromEntries(entries.map(([k, v]) => [k, decodeState(v)]))
  }
  return value
}
