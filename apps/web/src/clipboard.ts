// Copy and paste of nodes as code: to paste here or in another window.

import { pasteSnippet, snippetOf, type Edit, type NodeCell } from '@wada-wada/graph'
import { typed } from './keys.ts'
import { plural } from './plural.ts'
import type { Session } from './session.svelte.ts'
import type { Workspace } from './workspace.svelte.ts'

type Cells = Record<string, NodeCell>
type FreeCells = (cells: Cells) => Cells

interface ClipboardContext {
  session: Session
  workspace: Workspace
  /** What of the 3D view the clipboard uses: where the nodes are, and which cells are free. */
  view: () => { cells: () => Parameters<typeof snippetOf>[3]; freeCells: FreeCells } | undefined
  /** The code was typed in since it last ran, so the graph is not its graph. */
  edited: () => boolean
  apply: (edit: Edit) => boolean
  /** Tells in the corner. */
  say: (text: string) => void
}

export function createClipboard({
  session,
  workspace,
  view,
  edited,
  apply,
  say,
}: ClipboardContext) {
  return {
    /** Takes the selected nodes to the clipboard as code. */
    oncopy(event: ClipboardEvent) {
      if (typed(event) || !workspace.selected.length || !session.ready || edited()) return
      const { text, skipped } = snippetOf(
        workspace.code,
        session.graph,
        workspace.selected,
        view()?.cells(),
      )
      if (!text) {
        if (skipped.length) workspace.refused = `can't copy ${skipped[0]!.id}: ${skipped[0]!.why}`
        return
      }
      event.clipboardData?.setData('text/plain', text)
      event.preventDefault()
      say(`Copied ${plural(workspace.selected.length - skipped.length, 'node')}`)
      workspace.refused = skipped.length
        ? `${skipped.map((s) => s.id).join(', ')} not copied: ${skipped[0]!.why}`
        : ''
    },

    /** Adds the code on the clipboard to the document, and selects what it made. */
    onpaste(event: ClipboardEvent) {
      const text = event.clipboardData?.getData('text/plain')
      if (typed(event) || !text?.trim()) return
      event.preventDefault()
      workspace.refused = ''
      let pasted: ReturnType<typeof pasteSnippet>
      try {
        pasted = pasteSnippet(workspace.code, text)
      } catch (error) {
        workspace.refused = (error as Error).message
        return
      }
      const cells = view()?.freeCells(pasted.cells) ?? pasted.cells
      if (!apply({ type: 'paste', text })) return
      workspace.selected = pasted.ids
      workspace.placing = cells
    },
  }
}
