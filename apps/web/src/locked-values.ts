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
) => { main?: unknown; addable?: unknown; live?: boolean }

/** What was looked up for the last document and graph: the same lookups come again at every poll. */
let looked = {
  document: '',
  graph: undefined as Session['graph'] | undefined,
  found: new Map<string, boolean>(),
}

/** True when neither the main place nor a new one takes the change. A failed look is a lock. */
const fixedBy =
  (editing: Editing, kind: string) =>
  (document: string, graph: Session['graph'], name: string, node: string) => {
    if (looked.document !== document || looked.graph !== graph)
      looked = { document, graph, found: new Map() }
    const key = `${kind}\0${node}\0${name}`
    const kept = looked.found.get(key)
    if (kept !== undefined) return kept
    let fixed: boolean
    try {
      const { main, addable, live } = editing(document, graph, node, name)
      // a parameter of a module is not in the text, and can be set while it plays
      fixed = !main && !addable && !live
    } catch {
      fixed = true
    }
    looked.found.set(key, fixed)
    return fixed
  }
const fixedParam = fixedBy(paramEditing, 'param')
const fixedProp = fixedBy(propEditing, 'prop')

/** Nodes that are not in the code, or whose values are set while it runs: nothing of them is fixed there. */
const OUTSIDE = new Set([
  'Pad',
  'Keyboard',
  'MidiIn',
  'MidiOut',
  'MidiMonitor',
  'Tip',
  'Info',
  'Transport',
])

/** A Parameter slider is off without a target, or with one that cannot be changed. */
function sliderLocks(session: Session, editor: Pick<Editor, 'document'> | undefined, id: string) {
  const event = session.graph.nodes.find((n) => n.id === id)?.event
  if (event?.kind !== 'slider') return []
  // the range of a Variable slider is in its comment
  if (event.variable !== undefined) return ['min', 'max']
  const { to, param } = event
  if (!to || !param || !editor) return ['value']
  return fixedParam(editor.document, session.graph, param, to) ? ['value'] : []
}

let lastLocked = ''
let lastLockedValue: Record<string, string[]> = {}

/**
 * The parameters and properties that cannot be changed, by node. The same object again while
 * nothing is different, so that what depends on it is not told at every poll.
 */
export function lockedValues(
  session: Session,
  editor: Pick<Editor, 'document'> | undefined,
  pen = true,
) {
  const now = lockedNow(session, editor, pen)
  const text = JSON.stringify(now)
  if (text === lastLocked) return lastLockedValue
  lastLocked = text
  return (lastLockedValue = now)
}

function lockedNow(session: Session, editor: Pick<Editor, 'document'> | undefined, pen: boolean) {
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
          ? params.filter(
              // the pen is off: the text is not written, and what plays takes any value it has
              (param) =>
                !(!pen && param in (session.live[id]?.params ?? {})) &&
                fixedParam(editor.document, session.graph, param, id),
            )
          : params),
        ...(editor
          ? props.filter(
              // the device is of the browser, chosen apart from the code, which never says it
              (prop) => prop !== 'device' && fixedProp(editor.document, session.graph, prop, id),
            )
          : props.filter((prop) => prop !== 'device')),
      ]
      return [[id, off]]
    }),
  )
}
