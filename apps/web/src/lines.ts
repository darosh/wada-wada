// How lines of the code are named in the info panel.

/** `line 4, 7-13, 18`: runs of consecutive lines are shortened. */
export function formatLines(lines: readonly number[]): string {
  const sorted = [...new Set(lines)].toSorted((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length;) {
    let end = i
    while (sorted[end + 1] === sorted[end]! + 1) end++
    // two in a row are not shorter as a range
    if (end - i >= 2) parts.push(`${sorted[i]}-${sorted[end]}`)
    else for (let k = i; k <= end; k++) parts.push(String(sorted[k]))
    i = end + 1
  }
  return `line ${parts.join(', ')}`
}
