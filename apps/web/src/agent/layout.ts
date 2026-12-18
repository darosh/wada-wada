// The text of a document is the code and, at its end, the layout blocks that the app writes. An
// agent reads and changes the code: the blocks stay, unless it writes its own.
import { readMeta, stripMeta } from '@wada-wada/graph'

/** The code, without the layout blocks at its end. */
export const codeOf = (document: string) => stripMeta(document)

/** The layout blocks at the end of the document, as they are written: empty when there are none. */
export const blocksOf = (document: string) => document.slice(readMeta(document).start)

/** New code, followed by the blocks it had, unless it brings its own. */
export function withBlocks(code: string, blocks: string) {
  if (!blocks || blocksOf(code)) return code
  return `${code.trimEnd()}\n\n${blocks}`
}
