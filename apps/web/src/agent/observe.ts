// Hearing without ears: measures what reaches the output, and says what is wrong with it.
import { scopeId, type ScopeTarget } from '@wada-wada/sandbox'
import type { Workspace } from '../workspace.svelte.ts'
import {
  addSpectrum,
  addStereo,
  addWave,
  report,
  tally,
  type Measured,
  type Tally,
} from './measure.ts'
import { fail, type Result } from './types.ts'

/** The most that is measured at once. */
const MAX_SECONDS = 5
const DEFAULT_SECONDS = 0.5
/** How often the scopes are looked at. They show the last few thousand samples. */
const EVERY = 70

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Level = Pick<Measured, 'peak' | 'rms' | 'clipping' | 'silent'>

export interface Observed {
  seconds: number
  destinations: Measured[]
  nodes: Record<string, Level>
  needsUserAction?: 'audio-start'
}

/** The ids of the destinations in the graph. */
const destinationsOf = (w: Workspace) =>
  w.session.graph.nodes.filter((n) => n.type === 'AudioDestinationNode').map((n) => n.id)

/** A node is its id, or its name when only one has it. */
function resolve(w: Workspace, ref: string) {
  const ids = w.session.graph.nodes.map((n) => n.id)
  if (ids.includes(ref)) return ref
  const hits = ids.filter((id) => id.split('/').at(-1) === ref)
  return hits.length === 1 ? hits[0] : undefined
}

/**
 * Looks at the output and at some nodes for a while, and gives numbers: the highest peak, the level,
 * whether it clips or is silent, how wide the stereo image is, and the energy in eight bands.
 * It needs a run, which is not started here.
 */
export async function observe(
  w: Workspace,
  input: { seconds?: number; nodes?: string[] },
): Promise<Result<Observed>> {
  const { session } = w
  if (!session.playing) return fail('not-running', 'nothing runs', "take the step 'run' first")
  const seconds = Math.min(MAX_SECONDS, Math.max(0.1, input.seconds ?? DEFAULT_SECONDS))
  if (session.blocked)
    return { ok: true, seconds, destinations: [], nodes: {}, needsUserAction: 'audio-start' }

  const nodes: string[] = []
  for (const ref of input.nodes ?? []) {
    const id = resolve(w, ref)
    if (!id) return fail('unknown', `there is no node '${ref}'`)
    nodes.push(id)
  }
  const outputs = destinationsOf(w)
  const targets: ScopeTarget[] = [
    ...outputs.map((node) => ({ node, output: 0, stereo: true })),
    ...nodes.map((node) => ({ node, output: 0 })),
  ]
  const tallies = new Map<string, Tally>(targets.map((t) => [scopeId(t), tally()]))
  session.watched = targets
  try {
    const end = performance.now() + seconds * 1000
    while (performance.now() < end) {
      await sleep(EVERY)
      for (const target of targets) {
        const data = session.scopes[scopeId(target)]
        if (!data) continue
        const t = tallies.get(scopeId(target))!
        addWave(t, data.wave)
        if (data.left && data.right) addStereo(t, data.left, data.right)
        addSpectrum(t, data.spectrum, data.sampleRate)
      }
    }
  } finally {
    session.watched = []
  }
  const of = (target: ScopeTarget) => report(tallies.get(scopeId(target))!)
  return {
    ok: true,
    seconds,
    destinations: targets.slice(0, outputs.length).map(of),
    nodes: Object.fromEntries(
      targets.slice(outputs.length).map((t) => {
        const { peak, rms, clipping, silent } = of(t)
        return [t.node, { peak, rms, clipping, silent }]
      }),
    ),
  }
}

export interface Finding {
  code: 'clipping' | 'silent' | 'error' | 'dc-offset' | 'mono'
  node?: string
  message: string
  hint?: string
}

/** The node that is the loudest one next to the output, which is where a level is best lowered. */
function loudestBeforeOutput(w: Workspace) {
  const { graph, live } = w.session
  const outputs = new Set(destinationsOf(w))
  const into = graph.edges.filter((e) => e.kind !== 'tip' && outputs.has(e.to)).map((e) => e.from)
  const peak = (id: string) => live[id]?.signal?.peak ?? 0
  return into.find((id) => peak(id) >= 1) ?? into.find((id) => peak(id) > 0)
}

/** Measures for a short while, and says what is wrong with what is heard, with what to do about it. */
export async function check(
  w: Workspace,
): Promise<Result<{ findings: Finding[]; needsUserAction?: 'audio-start' }>> {
  const seen = await observe(w, { seconds: 0.5 })
  if (!seen.ok) return seen
  if (seen.needsUserAction) return { ok: true, findings: [], needsUserAction: seen.needsUserAction }
  const findings: Finding[] = []
  for (const message of w.session.errors.slice(0, 5))
    findings.push({ code: 'error', message, hint: 'fix the code, or undo the last change' })
  for (const d of seen.destinations) {
    if (d.silent && !w.session.errors.length)
      findings.push({
        code: 'silent',
        message: 'nothing reaches the output',
        hint: 'check that the sources are started and connected to the destination, and not muted',
      })
    if (d.clipping) {
      const node = loudestBeforeOutput(w)
      findings.push({
        code: 'clipping',
        ...(node ? { node } : {}),
        message: `the output reaches ${d.peak.toFixed(2)}, past full scale`,
        hint: node
          ? `lower the gain of '${node}', or put a gain below 1 before the destination`
          : 'put a gain below 1 before the destination',
      })
    }
    if (Math.abs(d.dc) > 0.05)
      findings.push({
        code: 'dc-offset',
        message: `the output sits ${d.dc.toFixed(2)} off zero`,
        hint: 'a high-pass filter at about 20 Hz takes it out',
      })
    if (!d.silent && d.correlation !== undefined && d.correlation > 0.999)
      findings.push({
        code: 'mono',
        message: 'both sides of the output are the same',
        hint: 'if a stereo image is wanted, detune or pan some voices apart',
      })
  }
  return { ok: true, findings }
}
