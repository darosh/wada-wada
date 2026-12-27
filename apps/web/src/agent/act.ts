// The steps of an agent: each one is an edit of the document, made as the user would make it.
import {
  bypassable,
  compositeTypes,
  eventTypes,
  nodeTypes,
  readMeta,
  type CompositeType,
  type Edit,
  type EventType,
  type NodeCell,
  type NodeType,
} from '@wada-wada/graph'
import type { Workspace } from '../workspace.svelte.ts'
import { stepSchemas } from './schemas.ts'
import { blocksOf, codeOf, withBlocks } from './layout.ts'
import { readFile, told, type Imported } from './music.ts'
import { linesOf, paramsOf } from './snapshot.ts'
import { fail, type AgentError, type Result } from './types.ts'

export type Step =
  | { action: 'add'; nodeType: string; cell?: NodeCell; floor?: number }
  | { action: 'connect'; from: string; to: string; param?: string }
  | { action: 'disconnect'; edge: string }
  | { action: 'delete'; node: string }
  | { action: 'setParam'; node: string; param: string; value: number }
  | { action: 'setProp'; node: string; prop: string; value: string | number | boolean }
  | { action: 'setTip'; node: string; text: string }
  | { action: 'move'; node: string; cell: NodeCell }
  | { action: 'group'; name: string; members: string[] }
  | { action: 'ungroup'; name: string }
  | { action: 'setSource'; code: string }
  | { action: 'setLines'; from: number; to: number; code: string }
  | { action: 'importMidi'; base64: string; fidelity?: number }
  | { action: 'newFile' }
  | { action: 'undo' }
  | { action: 'run' }
  | { action: 'stop' }
  | { action: 'play'; instrument: string; note?: number; velocity?: number; seconds?: number }
  | { action: 'clip'; node: string; state: 'start' | 'stop' }
  | { action: 'transport'; node: string; state?: 'play' | 'stop'; bpm?: number }
  | { action: 'mute'; node: string; on: boolean }
  | { action: 'bypass'; node: string; on: boolean }
  | { action: 'solo'; node: string; on: boolean }

export interface StepResult {
  ok: boolean
  /** The ids of what the step touched. */
  changed?: string[]
  /** A value that was set while a run plays: true when it showed in what plays, false when it did not within a few seconds (it may be automated). */
  seen?: boolean
  /** What an `importMidi` made. */
  imported?: Imported
  /** The id of the node that an `add` made. */
  created?: string
  /** What only the user can do before it goes on: the browser asks for a click. */
  needsUserAction?: 'audio-start'
  error?: AgentError
}

/** How long to wait for the graph to catch up with an edit. */
const SETTLE = 10_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Waits until the graph is the one of the text, as a step may name what the one before made. */
async function settled(w: Workspace, timeout = SETTLE) {
  const end = performance.now() + timeout
  while (performance.now() < end) {
    const { session } = w
    // nothing runs: the graph is not going to change
    if (session.source === undefined) return true
    if (session.source === w.code && session.ready && !session.loading) return true
    await sleep(20)
  }
  return false
}

/** How long to wait for a value that was set to show in what a snapshot says. */
const SEEN = 3000

/**
 * A value that a step set shows once the run has been made again and has been read: the step waits
 * for it, so that the next call finds it, and the agent does not have to ask again. A value that
 * does not show, as when it is automated, ends the wait with `seen: false`, and is not an error.
 */
async function seen(
  w: Workspace,
  id: string,
  param: string,
  value: number,
  result: StepResult,
): Promise<StepResult> {
  if (!w.session.playing) return result
  await settled(w)
  const end = performance.now() + SEEN
  while (performance.now() < end) {
    const node = w.session.graph.nodes.find((n) => n.id === id)
    const now = node ? paramsOf(w, node)[param] : undefined
    if (now !== undefined && Math.abs(now - value) <= 1e-6 * Math.max(1, Math.abs(value)))
      return { ...result, seen: true }
    await sleep(30)
  }
  return { ...result, seen: false }
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** What a person calls a node: the name after the last slash and after the kind of an event. */
const leafOf = (id: string) => id.split('/').at(-1)!.replace(/^\w+:/, '')

/** A node by its id, or by its name when only one has it, ignoring case and accents. */
function nodeId(w: Workspace, ref: string): { id: string } | { error: AgentError } {
  const ids = w.session.graph.nodes.map((n) => n.id)
  if (ids.includes(ref)) return { id: ref }
  const hits = ids.filter((id) => plain(leafOf(id)) === plain(ref) || plain(id) === plain(ref))
  if (hits.length === 1) return { id: hits[0]! }
  if (hits.length > 1)
    return {
      error: {
        code: 'ambiguous',
        message: `'${ref}' fits more than one node`,
        hint: `use one of: ${hits.join(', ')}`,
      },
    }
  return {
    error: {
      code: 'unknown',
      message: `there is no node '${ref}'`,
      hint: `the nodes are: ${ids.slice(0, 30).join(', ')}${ids.length > 30 ? ', …' : ''}`,
    },
  }
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''

/** Whether a step has what it needs, by the schema of its kind. */
function missing(step: Record<string, unknown>) {
  const schema = stepSchemas.find((s) => s.properties.action.const === step.action)!
  for (const name of schema.required) {
    const kind = (schema.properties as Record<string, { type?: string }>)[name]!.type
    const value = step[name]
    const good =
      kind === 'string'
        ? isText(value) || ((name === 'code' || name === 'text') && typeof value === 'string')
        : kind === 'number'
          ? typeof value === 'number' && Number.isFinite(value)
          : kind === 'array'
            ? Array.isArray(value)
            : kind === 'boolean'
              ? typeof value === 'boolean'
              : value !== undefined
    if (!good) return name
  }
  return undefined
}

const known = new Set<string>([...nodeTypes, ...eventTypes, ...compositeTypes])

function refused(w: Workspace, message = w.refused): StepResult {
  return { ok: false, error: { code: 'refused', message: message || 'the edit was not made' } }
}

/** Makes an edit as the agent, and says what it did. */
function edit(w: Workspace, command: Edit, changed: string[]): StepResult {
  return w.apply(command, 'agent') ? { ok: true, changed } : refused(w)
}

/** Checks that a step is one that is known and has what it needs, and finds the ids of its nodes. */
function prepare(
  w: Workspace,
  step: Step,
): { ids: Record<string, string> } | { error: AgentError } {
  const raw = step as Record<string, unknown>
  if (!stepSchemas.some((s) => s.properties.action.const === raw.action))
    return {
      error: {
        code: 'unknown-action',
        message: `there is no action '${String(raw.action)}'`,
        hint: `the actions are: ${stepSchemas.map((s) => s.properties.action.const).join(', ')}`,
      },
    }
  const lacking = missing(raw)
  if (lacking)
    return { error: { code: 'bad-step', message: `'${step.action}' needs '${lacking}'` } }
  // names of nodes become ids
  const ids: Record<string, string> = {}
  for (const key of ['node', 'from', 'to'] as const) {
    const ref = raw[key]
    if (typeof ref !== 'string') continue
    const found = nodeId(w, ref)
    if ('error' in found) return found
    ids[key] = found.id
  }
  return { ids }
}

/** A cell as it is written: a third number only for a floor other than the first. Not a cell unless it is whole numbers. */
function cellOf(cell: unknown, floor?: number): NodeCell | undefined {
  if (!Array.isArray(cell) || cell.length < 2 || cell.length > 3) return undefined
  const [q, r, own] = cell as number[]
  const at = own ?? floor ?? 0
  if (![q, r, at].every(Number.isInteger)) return undefined
  return at ? [q!, r!, at] : [q!, r!]
}

const badCell = (): StepResult =>
  stepFail(
    'bad-step',
    'a cell is [q, r] or [q, r, floor], whole numbers',
    'the floor is 0 for the first one, up is 1, down is -1',
  )

const occupied = (cell: NodeCell): StepResult =>
  stepFail(
    'occupied',
    `the cell [${cell[0]}, ${cell[1]}] is taken by a node, on this floor or another`,
    'seen from above nodes do not overlap, so a cell is free on every floor or on none: choose another, or leave out the cell to have the first free one',
  )

function addStep(w: Workspace, step: Extract<Step, { action: 'add' }>): StepResult {
  const { nodeType } = step
  if (!known.has(nodeType))
    return {
      ok: false,
      error: {
        code: 'bad-step',
        message: `'${nodeType}' is not a type that can be added`,
        hint: `use query with kind 'nodeType'`,
      },
    }
  const cell = cellOf(step.cell, step.floor)
  if (step.cell !== undefined && !cell) return badCell()
  if (cell && w.view?.fits?.(cell, { type: nodeType }) === false) return occupied(cell)
  if (step.floor !== undefined && !Number.isInteger(step.floor)) return badCell()
  const created = w.addNode(nodeType as NodeType | EventType | CompositeType, 'agent', {
    cell,
    floor: step.floor,
  })
  return created ? { ok: true, created, changed: [created] } : refused(w)
}

function disconnectStep(w: Workspace, id: string): StepResult {
  if (!w.session.graph.edges.some((e) => e.id === id))
    return {
      ok: false,
      error: {
        code: 'unknown',
        message: `there is no cable '${id}'`,
        hint: `the cables are: ${w.session.graph.edges.map((e) => e.id).join(', ')}`,
      },
    }
  return edit(w, { type: 'disconnect', edge: id }, [id])
}

function groupStep(w: Workspace, name: string, refs: string[]): StepResult {
  const members: string[] = []
  for (const ref of refs) {
    const found = nodeId(w, ref)
    if ('error' in found) return { ok: false, error: found.error }
    members.push(found.id)
  }
  return edit(w, { type: 'group', name, members }, members)
}

const CONTROLS = ['run', 'stop', 'play', 'clip', 'transport', 'mute', 'bypass', 'solo'] as const
type Control = Extract<Step, { action: (typeof CONTROLS)[number] }>
const isControl = (step: Step): step is Control =>
  (CONTROLS as readonly string[]).includes(step.action)

/** How long a run is given to say that the browser did not let audio start. */
const BLOCKED_AFTER = 300

/** Plays a note of an instrument of the document, and lets go of it after a while. */
async function playStep(
  w: Workspace,
  step: Extract<Step, { action: 'play' }>,
): Promise<StepResult> {
  const { session } = w
  if (!session.playing) return stepFail('not-running', 'nothing runs: take a run step first')
  if (!session.instruments.some((i) => i.name === step.instrument))
    return stepFail(
      'unknown',
      `there is no instrument '${step.instrument}'`,
      `the instruments are: ${session.instruments.map((i) => i.name).join(', ')}`,
    )
  const voice = await session.play(step.instrument, { note: step.note, velocity: step.velocity })
  if (voice !== undefined) setTimeout(() => session.release(voice), (step.seconds ?? 1) * 1000)
  return { ok: true, changed: [step.instrument] }
}

/** Lets sound pass a node, from its input to its output, or stops that. */
function bypassStep(w: Workspace, step: Extract<Step, { action: 'bypass' }>, id: string) {
  const { session } = w
  if (!bypassable(session.graph).includes(id))
    return stepFail(
      'not-bypassable',
      `'${id}' cannot be bypassed`,
      'only nodes with one input and one output can, such as filters and delays',
    )
  const set = new Set(session.bypassed)
  if (step.on) set.add(id)
  else set.delete(id)
  session.setMix(session.muted, session.soloed, set)
  return { ok: true, changed: [id] } satisfies StepResult
}

/** Starts or stops a sequence that plays now. */
function clipStep(w: Workspace, step: Extract<Step, { action: 'clip' }>, id: string): StepResult {
  const clip = w.session.live[id]?.clip
  if (!clip) return stepFail('unknown', `'${id}' is not a sequence that plays now`)
  w.session.clip(clip.id, step.state)
  return { ok: true, changed: [id] }
}

/** Plays or stops a transport of the code, and sets its tempo. Neither is written to the code. */
function transportStep(
  w: Workspace,
  step: Extract<Step, { action: 'transport' }>,
  id: string,
): StepResult {
  const transport = w.session.live[id]?.transport
  if (!transport)
    return stepFail(
      'unknown',
      `'${id}' is not a transport that exists now`,
      'take a run step first',
    )
  if (step.state === undefined && step.bpm === undefined)
    return stepFail('bad-step', "'transport' needs 'state' or 'bpm'")
  if (step.bpm !== undefined && !(step.bpm >= 20 && step.bpm <= 300))
    return stepFail('bad-step', 'bpm is from 20 to 300')
  if (step.bpm !== undefined) w.session.transport(transport.id, 'tempo', step.bpm)
  if (step.state) w.session.transport(transport.id, step.state)
  return { ok: true, changed: [id] }
}

/** The user is listening: a run of theirs is not started over or stopped by an agent. */
const takenByUser = (session: Workspace['session'], step: Control) =>
  (step.action === 'run' || step.action === 'stop') && session.playing && !session.silent

/** What starts and stops the sound, and what is done to it while it plays. */
async function controlStep(
  w: Workspace,
  step: Control,
  ids: Record<string, string>,
  /** The user is the one who takes the step. */
  user = false,
) {
  const { session } = w
  if (!user && takenByUser(session, step))
    return stepFail(
      'user-playing',
      'the user is playing: it is not for an agent to restart or stop that',
      'measure it with observe, or ask the user to stop it',
    )
  switch (step.action) {
    case 'run': {
      void session.run(w.code, false, w.silentAgent, false)
      if (!(await settled(w))) return stepFail('timeout', 'the run did not start')
      await sleep(BLOCKED_AFTER)
      const result: StepResult = { ok: true, changed: ['run'] }
      if (session.blocked) result.needsUserAction = 'audio-start'
      return result
    }
    case 'stop':
      session.stop()
      return { ok: true, changed: ['run'] } satisfies StepResult
    case 'play':
      return playStep(w, step)
    case 'clip':
      return clipStep(w, step, ids.node!)
    case 'transport':
      return transportStep(w, step, ids.node!)
    case 'bypass':
      return bypassStep(w, step, ids.node!)
    case 'mute':
    case 'solo': {
      const muting = step.action === 'mute'
      const set = new Set(muting ? session.muted : session.soloed)
      if (step.on) set.add(ids.node!)
      else set.delete(ids.node!)
      if (muting) session.setMix(set, session.soloed)
      else session.setMix(session.muted, set)
      return { ok: true, changed: [ids.node!] } satisfies StepResult
    }
  }
}

const stepFail = (code: string, message: string, hint?: string): StepResult => ({
  ok: false,
  error: { code, message, ...(hint === undefined ? {} : { hint }) },
})

/** A MIDI file as clips: read and compacted in the page, then written as one edit. */
async function importStep(
  w: Workspace,
  step: { base64: string; fidelity?: number },
): Promise<StepResult> {
  const read = await readFile(step.base64, step.fidelity)
  if (!read.ok) return { ok: false, error: read.error }
  // an edit needs the graph of the code as it is now
  if (!(await settled(w))) return stepFail('timeout', 'the graph did not catch up')
  const { result } = read
  const done = edit(
    w,
    {
      type: 'importClips',
      cps: result.cps,
      clips: result.clips.map(({ name, pattern }) => ({ name, pattern })),
    },
    ['document'],
  )
  return done.ok ? { ...done, imported: told(result) } : done
}

async function setParamStep(
  w: Workspace,
  step: { param: string; value: number },
  node: string,
): Promise<StepResult> {
  const done = edit(w, { type: 'setParam', node, param: step.param, value: step.value }, [node])
  return done.ok ? await seen(w, node, step.param, step.value, done) : done
}

function sourceStep(w: Workspace, code: string): StepResult {
  const done = w.setSource(withBlocks(code, blocksOf(w.code)), 'agent')
  return done.ok
    ? { ok: true, changed: ['document'] }
    : { ok: false, error: { code: 'syntax', message: done.reason } }
}

async function takeStep(w: Workspace, step: Step, hooks: Hooks): Promise<StepResult> {
  const prepared = prepare(w, step)
  if ('error' in prepared) return { ok: false, error: prepared.error }
  const { ids } = prepared
  if (isControl(step)) return controlStep(w, step, ids, hooks.user)
  switch (step.action) {
    case 'add':
      return addStep(w, step)
    case 'connect':
      return edit(w, { type: 'connect', from: ids.from!, to: ids.to!, param: step.param }, [
        ids.from!,
        ids.to!,
      ])
    case 'disconnect':
      return disconnectStep(w, step.edge)
    case 'delete':
      return edit(w, { type: 'delete', node: ids.node! }, [ids.node!])
    case 'setParam':
      return setParamStep(w, step, ids.node!)
    case 'setProp':
      return edit(w, { type: 'setProp', node: ids.node!, prop: step.prop, value: step.value }, [
        ids.node!,
      ])
    case 'setTip':
      return edit(w, { type: 'setProp', node: ids.node!, prop: 'text', value: step.text }, [
        ids.node!,
      ])
    case 'move':
      return moveStep(w, step.cell, ids.node!)
    case 'group':
      return groupStep(w, step.name, step.members)
    case 'ungroup':
      return edit(w, { type: 'ungroup', name: step.name }, [step.name])
    case 'setSource':
      return sourceStep(w, step.code)
    case 'setLines':
      return linesStep(w, step)
    case 'importMidi':
      return importStep(w, step)
    case 'newFile':
      return newFileStep(hooks)
    case 'undo':
      return w.undo() ? { ok: true, changed: ['document'] } : refused(w, 'there is nothing to undo')
  }
}

function moveStep(w: Workspace, wanted: unknown, node: string): StepResult {
  const cell = cellOf(wanted)
  if (!cell) return badCell()
  if (w.view?.fits?.(cell, { node }) === false) return occupied(cell)
  const cells = { ...readMeta(w.code).meta?.cells, ...w.view?.cells(), [node]: cell }
  return edit(w, { type: 'place', cells }, [node])
}

/** What the page does for a step that is not an edit of the document. */
export interface Hooks {
  /** Opens a new file, as the menu does. */
  newFile?(): void
  /** The user drives, as in the scenario panel: what they play may be stopped and run again. */
  user?: boolean
}

/** A new file, as the menu makes it: the document that was open stays in its slot, and `undo` does not come back to it. */
function newFileStep(hooks: Hooks): StepResult {
  if (!hooks.newFile) return stepFail('unsupported', 'this page cannot open a new file')
  hooks.newFile()
  return { ok: true, changed: ['document'] }
}

/** Replaces lines `from` to `to` (counted from 1) of the document; `to` below `from` inserts before `from`. */
function linesStep(w: Workspace, step: { from: number; to: number; code: string }): StepResult {
  const lines = linesOf(codeOf(w.code))
  const { from, to } = step
  const whole = Number.isInteger(from) && Number.isInteger(to)
  if (!whole || from < 1 || from > lines.length + 1 || to < from - 1 || to > lines.length)
    return refused(w, `lines ${from} to ${to} are not in a document of ${lines.length} lines`)
  const text = step.code.replace(/\n$/, '')
  const next = [...lines.slice(0, from - 1), ...(text === '' ? [] : [text]), ...lines.slice(to)]
  const done = w.setSource(
    withBlocks(next.join('\n') + (codeOf(w.code).endsWith('\n') ? '\n' : ''), blocksOf(w.code)),
    'agent',
  )
  return done.ok
    ? { ok: true, changed: ['document'] }
    : { ok: false, error: { code: 'syntax', message: done.reason } }
}

/** Takes the steps in order. A step that fails ends the call, and what was done before it stays. */
export async function act(
  w: Workspace,
  input: { steps: Step[] },
  hooks: Hooks = {},
): Promise<Result<{ steps: StepResult[] }>> {
  if (w.edited)
    return fail(
      'busy',
      'the text was typed over and has not been run: nothing is changed',
      'try again when the user has run it',
    )
  const steps: StepResult[] = []
  for (const step of input.steps) {
    // a step may name what the one before it made, and the first one may come right after a load
    // that started a warm-up: an edit is refused while the session is not ready
    if (!(await settled(w))) return fail('timeout', 'the graph did not catch up with the last step')
    w.applied = []
    let result = await takeStep(w, step, hooks)
    // numbers that a change of the text put in place on what plays: the step waits for them to show
    for (const c of result.ok ? w.applied : [])
      result = await seen(w, c.node, c.param, c.value, result)
    steps.push(result)
    if (!result.ok) break
  }
  // what comes next reads the graph: it is there when the call is answered
  if (steps.some((s) => s.ok)) await settled(w)
  return { ok: true, steps }
}
