// Deleting nodes of events: what goes out of the code, and out of the metadata block.
import type { Change } from './changes.ts'
import { instrumentOf, nameOf, replaying } from './event-names.ts'
import { clipSites } from './events.ts'
import { infosOf } from './infos.ts'
import { transportId, transportsOf } from './transports.ts'
import { inlineTipsOf, isInlineName } from './inline-tips.ts'
import type { Instrument } from './instruments.ts'
import {
  forgetInfos,
  forgetTips,
  playedBy,
  readMeta,
  tipsPointAt,
  type Meta,
  type MetaClip,
} from './meta.ts'
import type { Graph } from './model.ts'
import type { AnyNode, Program } from './program.ts'
import { arrange, lineOf, refuse, remove, without } from './text.ts'

const listsInstrument = (p: { instruments?: string[] }, instrument?: string) =>
  instrument !== undefined && !!p.instruments?.includes(instrument)

/** Whether a list of pads or MIDI inputs has one that plays the instrument. */
const holds = (list: Record<string, { instruments?: string[] }> | undefined, instrument?: string) =>
  Object.values(list ?? {}).some((p) => listsInstrument(p, instrument))

/** What a list of pads or MIDI inputs plays is without the instrument. */
function letGo(list: Record<string, { instruments?: string[] }>, instrument?: string) {
  for (const [name, was] of Object.entries(list)) {
    if (!listsInstrument(was, instrument)) continue
    const { instruments: _, ...rest } = was
    const left = was.instruments!.filter((i) => i !== instrument)
    list[name] = left.length ? { ...rest, instruments: left } : rest
  }
}

/** Whether the block has an entry of a sequence that is the deleted node, or sends to it. */
function clipsSending(meta: Meta | undefined, id: string, instrument?: string): boolean {
  const clips = meta?.clips ?? {}
  if (id.startsWith('clip:') && clips[nameOf(id)]) return true
  return (
    instrument !== undefined &&
    Object.values(clips).some((c) => c.instruments?.includes(instrument))
  )
}

/** Takes a deleted sequence out of the block, and a deleted node out of what sequences send to. */
function forgetClips(clips: Record<string, MetaClip>, id: string, instrument?: string) {
  if (id.startsWith('clip:')) delete clips[nameOf(id)]
  for (const [name, clip] of Object.entries(clips)) {
    const left = (clip.instruments ?? []).filter((i) => i !== instrument)
    if (left.length === (clip.instruments ?? []).length) continue
    if (left.length) clips[name] = { ...clip, instruments: left }
    else delete clips[name]
  }
}

/** The keyboards of the block that play the instrument. */
function keyboardsPlaying(meta: Meta | undefined, instrument?: string) {
  return Object.entries(meta?.keyboards ?? {}).filter(
    ([, k]) => instrument !== undefined && playedBy(k).includes(instrument),
  )
}

/** Whether the block has a place, a group, or a tip or info that points at the node. */
function mentions(meta: Meta | undefined, id: string): boolean {
  return (
    tipsPointAt(meta, id) ||
    Object.values(meta?.infos ?? {}).some((info) => info.to?.includes(id)) ||
    !!meta?.nodes?.[id] ||
    !!meta?.cells?.[id] ||
    Object.values(meta?.groups ?? {}).some((g) => g.members.includes(id))
  )
}

/**
 * Takes the place and groups of a deleted node out of the metadata block, and lets the
 * keyboards that played it have none. Nothing when the block has nothing to change.
 */
export function tidy(
  document: string,
  id: string,
  instrument?: string,
  drop?: Parameters<typeof arrange>[1],
): Change[] {
  const { meta } = readMeta(document)
  const played = keyboardsPlaying(meta, instrument)
  const listing = [meta?.pads, meta?.midi, meta?.jigs].some((list) => holds(list, instrument))
  const sent = clipsSending(meta, id, instrument)
  if (!drop && !mentions(meta, id) && !played.length && !listing && !sent) return []
  return arrange(document, (meta) => {
    const { nodes, cells, groups, keyboards, pads, midi, jigs, clips, tips, infos } = meta
    drop?.(meta)
    forgetTips(tips, id)
    forgetInfos(infos, id)
    forgetClips(clips, id, instrument)
    delete nodes[id]
    delete cells[id]
    without(groups, [id])
    for (const [keys, keyboard] of played)
      keyboards[keys] = replaying(
        keyboard,
        playedBy(keyboard).filter((i) => i !== instrument),
      )
    for (const list of [pads, midi, jigs]) letGo(list, instrument)
    // a plugin with nothing of its own left in the block has no entry
    for (const [key, was] of Object.entries(jigs)) if (!Object.keys(was).length) delete jigs[key]
  })
}

/** The senders and outputs that are in a list of the block, and nothing else of the node is. */
const LISTED = {
  Keyboard: 'keyboards',
  Pad: 'pads',
  MidiOut: 'midiOut',
  MidiMonitor: 'monitors',
} as const

/** Nodes that are in a list of the block, with their tips and infos, place and groups. */
const KEPT = { MidiIn: 'midi', Slider: 'sliders', Tip: 'tips' } as const

/** An info is the tags of its calls: without them the calls stay and say nothing. */
function deleteInfo(document: string, id: string): Change[] {
  const name = nameOf(id)
  const tags = infosOf(document).filter((call) => call.id === name)
  if (!tags.length) refuse(`there is no tag of ${id} in the code`)
  return [
    ...tags.map((call): Change => ({ from: call.start, to: call.from, insert: '' })),
    ...tidy(document, id, id, ({ infos }) => {
      delete infos[name]
    }),
  ]
}

/** Refuses when the variable is used outside of the statement that goes. */
function usedAt(document: string, program: Program, variable: string, from: number, to: number) {
  for (const { identifier } of program.top.get(variable)?.references ?? []) {
    const at = (identifier as unknown as AnyNode).start
    if (at < from || at >= to) refuse(`${variable} is also used on line ${lineOf(document, at)}`)
  }
}

function deleteClip(document: string, program: Program, id: string): Change[] {
  const clip = clipSites(program).find((c) => c.id === id) ?? refuse(`there is no node ${id}`)
  if (clip!.variable)
    usedAt(document, program, clip!.variable, clip!.statement.start, clip!.statement.end)
  if (clip!.statement.type === 'VariableDeclaration' && clip!.statement.declarations.length > 1)
    refuse('declared together with other variables')
  return [remove(document, clip!.statement), ...tidy(document, id)]
}

/** A transport of the code goes with its comment, unless something else of the code uses the variable. */
function deleteTransport(document: string, program: Program, id: string): Change[] {
  const site =
    transportsOf(document).find((t) => transportId(t.name) === id) ??
    refuse(`there is no node ${id}`)
  usedAt(document, program, site.name, site.start, site.end)
  return [remove(document, { start: site.start, end: site.end }), ...tidy(document, id)]
}

function deleteInstrument(
  document: string,
  program: Program,
  graph: Graph,
  instruments: Instrument[],
  id: string,
): Change[] {
  const instrument = instrumentOf(instruments, id) ?? refuse(`there is no node ${id}`)
  const users = graph.edges.filter((e) => e.to === id && e.from.startsWith('clip:'))
  if (users.length) refuse(`${nameOf(users[0]!.from)} plays it`)
  usedAt(document, program, instrument!.name, instrument!.start, instrument!.end)
  return [remove(document, instrument!), ...tidy(document, id, instrument!.name)]
}

export function deleteEvent(
  document: string,
  program: () => Program,
  graph: Graph,
  instruments: Instrument[],
  id: string,
): Change[] {
  const node = graph.nodes.find((n) => n.id === id) ?? refuse(`there is no node ${id}`)
  const name = nameOf(id)
  const type = node!.type

  // the senders that played it have none
  if (type in LISTED) {
    const list = LISTED[type as keyof typeof LISTED]
    return tidy(document, id, id, (meta) => {
      delete meta[list][name]
    })
  }
  if (type === 'Slider' && node!.event?.kind === 'slider' && node!.event.variable)
    return refuse('a Variable slider is removed in the code')
  // an inline tip is its comment, which goes with its line when nothing else is on it
  if (type === 'Tip' && isInlineName(name)) {
    const tip =
      inlineTipsOf(document).find((t) => t.name === name) ?? refuse(`there is no node ${id}`)
    return [remove(document, tip!), ...tidy(document, id)]
  }
  if (type in KEPT) {
    const list = KEPT[type as keyof typeof KEPT]
    return arrange(document, (meta) => {
      delete meta[list][name]
      forgetTips(meta.tips, id)
      forgetInfos(meta.infos, id)
      delete meta.nodes[id]
      delete meta.cells[id]
      without(meta.groups, [id])
    })
  }
  if (type === 'Info') return deleteInfo(document, id)
  if (type === 'Clip') return deleteClip(document, program(), id)
  if (type === 'Transport') return deleteTransport(document, program(), id)
  return deleteInstrument(document, program(), graph, instruments, id)
}
