// Text cut short to a width.

/**
 * `text` as it is when it fits `width`, else the most of it that fits with an ellipsis
 * at the end, or at the start when `fromStart`, where the rest is cut.
 */
export function fitText(
  text: string,
  width: number,
  measure: (text: string) => number,
  fromStart = false,
): string {
  if (measure(text) <= width) return text
  const cut = (n: number) =>
    fromStart ? `…${text.slice(text.length - n)}` : `${text.slice(0, n)}…`
  // the longest piece that fits: the width grows with the length
  let [low, high] = [0, text.length - 1]
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (measure(cut(mid)) <= width) low = mid
    else high = mid - 1
  }
  return low > 0 || measure('…') <= width ? cut(low) : ''
}
