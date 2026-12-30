// Tab through the nodes of the 3D view: the view is one stop of the tab chain of the page, and
// inside it Tab goes from node to node.

/** Tab (1) or Shift+Tab (-1) alone, with none of the other modifiers. */
export const tabStep = (event: KeyboardEvent): 1 | -1 | undefined =>
  event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey
    ? event.shiftKey
      ? -1
      : 1
    : undefined

/**
 * The node that Tab goes to from `current`, one step on in `by`. Without a node that is current
 * it is the first one, or the last going back. Past the last (or before the first) it is none:
 * the focus goes on to what is next in the page.
 */
export function stepNode(
  ids: readonly string[],
  current: string | undefined,
  by: 1 | -1,
): string | undefined {
  const at = current === undefined ? -1 : ids.indexOf(current)
  if (at < 0) return by > 0 ? ids[0] : ids.at(-1)
  return ids[at + by]
}
