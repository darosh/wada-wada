// Small helpers for edits of the text.
import type { Change } from './changes.ts'
import { readMeta, writeMeta, type Meta } from './meta.ts'
import type { AnyNode, Program } from './program.ts'

export const refuse: (reason: string) => never = (reason) => {
  throw new Error(reason)
}

export const lineOf = (document: string, position: number) =>
  document.slice(0, position).split('\n').length

/** Adds lines after a statement of the top level. */
export function insertAfter(
  document: string,
  statement: Pick<AnyNode, 'start' | 'end'>,
  code: string,
): Change {
  const newline = document.indexOf('\n', statement.end)
  const rest = document.slice(statement.end, newline < 0 ? document.length : newline)
  // after a comment on the same line, but not after other code
  const at = /^\s*(\/\/.*)?$/.test(rest) ? statement.end + rest.trimEnd().length : statement.end
  return { from: at, to: at, insert: `\n${code}` }
}

/** Takes a statement out, with its line if nothing else is on it. */
export function remove(document: string, statement: Pick<AnyNode, 'start' | 'end'>): Change {
  const from = document.lastIndexOf('\n', statement.start - 1) + 1
  const newline = document.indexOf('\n', statement.end)
  const to = newline < 0 ? document.length : newline + 1
  const alone =
    !document.slice(from, statement.start).trim() && !document.slice(statement.end, to).trim()
  return alone ? { from, to, insert: '' } : { from: statement.start, to: statement.end, insert: '' }
}

/** The first `const … = new AudioContext()` of the top level. */
export function audioContext(program: Program) {
  return [...program.top.values()].find((variable) => {
    const init = (variable.defs[0]?.node as unknown as AnyNode | undefined)?.init as AnyNode
    const callee = init?.type === 'NewExpression' ? init.callee : undefined
    return (callee?.property ?? callee)?.name?.endsWith('AudioContext')
  })
}

/** Adds statements at the end of the code of index.js. */
export function append(document: string, program: Program, code: string): Change {
  const newline = document[program.end] === '\n' ? '' : '\n'
  return { from: program.end, to: program.end, insert: `\n\n${code}${newline}` }
}

type Arranged = Required<
  Pick<
    Meta,
    | 'nodes'
    | 'cells'
    | 'groups'
    | 'keyboards'
    | 'pads'
    | 'midi'
    | 'midiOut'
    | 'monitors'
    | 'clips'
    | 'tips'
    | 'infos'
    | 'sliders'
    | 'jigs'
    | 'collapsed'
  >
>

/** Changes the metadata block. Entries of nodes that don't exist now are kept. */
export function arrange(document: string, change: (meta: Arranged) => void) {
  const { meta, error } = readMeta(document)
  if (error) refuse(error)
  const nodes = { ...meta?.nodes }
  const cells = { ...meta?.cells }
  const groups = { ...meta?.groups }
  const keyboards = { ...meta?.keyboards }
  const pads = { ...meta?.pads }
  const midi = { ...meta?.midi }
  const midiOut = { ...meta?.midiOut }
  const monitors = { ...meta?.monitors }
  const clips = { ...meta?.clips }
  const tips = { ...meta?.tips }
  const infos = { ...meta?.infos }
  const sliders = { ...meta?.sliders }
  const jigs = { ...meta?.jigs }
  const collapsed = { ...meta?.collapsed }
  change({
    nodes,
    cells,
    groups,
    keyboards,
    pads,
    midi,
    midiOut,
    monitors,
    clips,
    tips,
    infos,
    sliders,
    jigs,
    collapsed,
  })
  for (const [name, group] of Object.entries(groups)) if (!group.members.length) delete groups[name]
  const next: Meta = { ...meta }
  const lists = {
    nodes,
    cells,
    groups,
    keyboards,
    pads,
    midi,
    midiOut,
    monitors,
    clips,
    tips,
    infos,
    sliders,
    jigs,
    collapsed,
  }
  // a list that is empty is not written
  for (const [key, list] of Object.entries(lists))
    if (Object.keys(list).length) next[key] = list
    else delete next[key]
  return writeMeta(document, next)
}

export const without = (groups: NonNullable<Meta['groups']>, ids: string[]) => {
  for (const [name, group] of Object.entries(groups))
    groups[name] = { ...group, members: group.members.filter((m) => !ids.includes(m)) }
}
