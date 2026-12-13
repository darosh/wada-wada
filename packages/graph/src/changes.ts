/** Replaces `from..to` of the document. All edits are lists of these, so other text stays. */
export interface Change {
  from: number
  to: number
  insert: string
}

/** The changes refer to the original text and must not overlap. */
export function applyChanges(document: string, changes: Change[]): string {
  let result = ''
  let at = 0
  for (const { from, to, insert } of changes.toSorted((a, b) => a.from - b.from || a.to - b.to)) {
    if (from < at) throw new Error('overlapping changes')
    result += document.slice(at, from) + insert
    at = to
  }
  return result + document.slice(at)
}
