// What an edit does to the text of the document, without the app around it.
import {
  applyChanges,
  editChanges,
  paramEditing,
  propEditing,
  readMeta,
  type Edit,
  type Graph,
} from '@wada-wada/graph'

/** The new text, or why the edit was not made. */
export type AppliedEdit =
  | {
      ok: true
      next: string
      /** The id of what an `add` made. */
      added?: string
      /** The new value can be applied to what is playing. */
      ramped: boolean
    }
  | { ok: false; reason: string }

/** Whether a node is a pad or a keyboard, which have their values in the metadata block. */
export const isInMeta = (id: string) =>
  id.startsWith('pad:') ||
  id.startsWith('keyboard:') ||
  id.startsWith('midi:') ||
  id.startsWith('midiout:') ||
  id.startsWith('monitor:') ||
  id.startsWith('tip:') ||
  id.startsWith('info:') ||
  id.startsWith('slider:')

/** The id of the keyboard or pad that an `add` wrote to the block at the end of the document. */
function metaMade(
  code: string,
  next: string,
  list: 'keyboards' | 'pads' | 'midi' | 'midiOut' | 'monitors' | 'tips' | 'sliders',
  prefix: string,
) {
  const was = readMeta(code).meta?.[list] ?? {}
  const name = Object.keys(readMeta(next).meta?.[list] ?? {}).find((n) => !(n in was))
  return name === undefined ? undefined : `${prefix}:${name}`
}

/** The id of the keyboard, pad or tip that an `add` of this type made in the block. */
function metaAdded(code: string, nodeType: string, next: string) {
  const lists = {
    Keyboard: ['keyboards', 'keyboard'],
    Pad: ['pads', 'pad'],
    MidiIn: ['midi', 'midi'],
    MidiOut: ['midiOut', 'midiout'],
    MidiMonitor: ['monitors', 'monitor'],
    Tip: ['tips', 'tip'],
    Slider: ['sliders', 'slider'],
  } as const
  const found = lists[nodeType as keyof typeof lists]
  return found && metaMade(code, next, found[0], found[1])
}

/** The id of what an `add` made, for it to be selected: those of the document have a prefix. */
function addedId(edit: Extract<Edit, { type: 'add' }>, changes: { insert: string }[]) {
  // the first at the start of a line: a class may have constants of its own
  const name = /^const (\w+)/m.exec(changes.at(-1)!.insert)?.[1]
  if (name && edit.nodeType === 'Instrument') return `instrument:${name}`
  if (name && edit.nodeType === 'Clip') return `clip:${name}`
  if (name && edit.nodeType === 'Transport') return `transport:${name}`
  return name
}

/** Whether the new value of a param or property can be applied to what is playing. */
function isRamped(code: string, graph: Graph, edit: Edit) {
  // the note of a pad and the keys of a keyboard are in the metadata block, not in what plays
  if (edit.type === 'setParam' && isInMeta(edit.node)) return false
  if (edit.type === 'setParam') return paramEditing(code, graph, edit.node, edit.param).live
  // the module plays with what is written
  if (edit.type === 'setState') return true
  if (edit.type === 'setProp') return propEditing(code, graph, edit.node, edit.prop).live
  return false
}

/** Makes the edit on the text of the document, which the graph was made from. Never throws. */
export function applyEdit(code: string, graph: Graph, edit: Edit): AppliedEdit {
  try {
    const changes = editChanges(code, graph, edit)
    const next = applyChanges(code, changes)
    const ramped = isRamped(code, graph, edit)
    const added =
      edit.type === 'add'
        ? (addedId(edit, changes) ?? metaAdded(code, edit.nodeType, next))
        : undefined
    return { ok: true, next, added, ramped }
  } catch (error) {
    return { ok: false, reason: (error as Error).message }
  }
}
