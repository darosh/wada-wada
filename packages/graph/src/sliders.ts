// Sliders: what an edit of the value of one means. See FILE_FORMAT.md.
import type { Edit } from './edit.ts'
import type { Graph } from './model.ts'

type SetParam = Extract<Edit, { type: 'setParam' }>

/**
 * The value of a connected Parameter slider is that of its target: the edit of it. Any
 * other edit is as it is.
 */
export function sliderEdit(graph: Graph, edit: SetParam): SetParam {
  const event = graph.nodes.find((n) => n.id === edit.node)?.event
  if (event?.kind !== 'slider' || edit.param !== 'value') return edit
  const { to, param } = event
  return to && param ? { type: 'setParam', node: to, param, value: edit.value } : edit
}
