import { compositeTypes, eventTypes, nodeTypes } from '@wada-wada/graph'
import type { Workspace } from '../workspace.svelte.ts'
import { codeOf } from './layout.ts'
import { linesOf } from './snapshot.ts'
import type { Result } from './types.ts'

export type QueryKind = 'node' | 'nodeType' | 'instrument' | 'example' | 'line'

/** How many items come in one answer. */
const PAGE = 50

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Finds what is there by name: the nodes of the graph, the node types that can be added, the
 * instruments of the document and the examples; or the lines of the document, which a text picks. `from` goes on where an answer with `more` ended.
 */
export function query(
  w: Workspace,
  input: { text?: string; kind?: QueryKind; from?: number },
  examples: readonly string[],
): Result<{ items: { id: string; label: string }[]; more?: number; next?: number }> {
  const all: { id: string; label: string }[] = (() => {
    switch (input.kind ?? 'node') {
      case 'nodeType':
        return [...nodeTypes, ...eventTypes, ...compositeTypes].map((id) => ({ id, label: id }))
      case 'instrument':
        return w.session.instruments.map((i) => ({ id: i.name, label: i.name }))
      case 'line':
        // the id is the number of the line, as `setLines` takes it
        return linesOf(codeOf(w.code)).map((text, i) => ({ id: String(i + 1), label: text }))
      case 'example':
        return examples.map((id) => ({ id, label: id }))
      default:
        return w.session.graph.nodes.map((n) => ({ id: n.id, label: `${n.id} (${n.type})` }))
    }
  })()
  const wanted = plain(input.text ?? '')
  const lines = input.kind === 'line'
  // lines are told by their number, and `from` is one: the line to start at, counted from 1.
  // Others go on by their offset, counted from 0
  const from = Math.max(lines ? 1 : 0, Math.floor(input.from ?? (lines ? 1 : 0)))
  const found = all
    .filter((item) => !lines || Number(item.id) >= from)
    .filter((item) => plain(item.label).includes(wanted))
  const items = lines ? found.slice(0, PAGE) : found.slice(from, from + PAGE)
  const more = found.length - items.length - (lines ? 0 : from)
  // what `from` is for the next answer, so that nobody has to count
  const next = lines ? Number(items.at(-1)?.id) + 1 : from + items.length
  return { ok: true, items, ...(more > 0 ? { more, next } : {}) }
}
