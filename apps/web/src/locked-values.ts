// Which values of the nodes in 3D cannot be changed there, because the code gives them in a way that
// an edit cannot reach.

import { paramEditing, propEditing } from '@wada-wada/graph'
import { editableOf } from '@wada-wada/ui-3d'
import type { Editor } from './edits.ts'
import type { Session } from './session.svelte.ts'

type Editing = (
  document: string,
  graph: Session['graph'],
  node: string,
  name: string,
) => { main?: unknown; addable?: unknown }

/** True when neither the main place nor a new one takes the change. A failed look is a lock. */
const fixedBy =
  (editing: Editing) => (document: string, graph: Session['graph'], name: string, node: string) => {
    try {
      const { main, addable } = editing(document, graph, node, name)
      return !main && !addable
    } catch {
      return true
    }
  }
const fixedParam = fixedBy(paramEditing)
const fixedProp = fixedBy(propEditing)

/** Nodes that are not in the code: nothing of them is fixed there. */
const OUTSIDE = new Set(['Pad', 'Keyboard', 'MidiIn', 'MidiOut', 'MidiMonitor', 'Tip'])

/** A Parameter slider is off without a target, or with one that cannot be changed. */
function sliderLocks(session: Session, editor: Editor | undefined, id: string) {
  const event = session.graph.nodes.find((n) => n.id === id)?.event
  if (event?.kind !== 'slider') return []
  // the range of a Variable slider is in its comment
  if (event.variable !== undefined) return ['min', 'max']
  const { to, param } = event
  if (!to || !param || !editor) return ['value']
  return fixedParam(editor.document, session.graph, param, to) ? ['value'] : []
}

/** The parameters and properties that cannot be changed, by node. */
export function lockedValues(session: Session, editor: Editor | undefined) {
  return Object.fromEntries(
    session.graph.nodes.flatMap(({ id, type }) => {
      if (type === 'Slider') return [[id, sliderLocks(session, editor, id)]]
      const found = editableOf(type)
      if (!found) return []
      if (OUTSIDE.has(type)) return [[id, []]]
      const { props } = found
      // a worklet has the parameters that its processor declares
      const params = found.named ? Object.keys(session.live[id]?.params ?? {}) : found.params
      const off = [
        ...(editor
          ? params.filter((param) => fixedParam(editor.document, session.graph, param, id))
          : params),
        ...(editor
          ? props.filter((prop) => fixedProp(editor.document, session.graph, prop, id))
          : props),
      ]
      return [[id, off]]
    }),
  )
}
