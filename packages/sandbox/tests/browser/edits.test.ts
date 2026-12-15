// The "done when" of roadmap stage 3: after any edit the code still runs outside
// wada-wada, and untouched text is unchanged.
import {
  applyChanges,
  choicesOf,
  editChanges,
  nodeTypes,
  paramEditing,
  splitFiles,
  stripMeta,
  type Edit,
  type Field,
  type Graph,
  type NodeLive,
} from '@wada-wada/graph'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { fromClick } from './click.ts'
import { fixture } from '../fixtures.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

const examples: Record<string, string> = {
  modulation: fixture('modulation-loop'),
  voices: fixture('timer-voices'),
  helper: fixture('helper-worklet'),
  tone: fixture('lib-tone'),
  undertone: fixture('lib-undertone'),
  composite: fixture('composite'),
  'composite-timer': fixture('composite-timer'),
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let sandbox: Sandbox | undefined
afterAll(() => sandbox?.dispose())

/** Runs a document in wada-wada. */
async function open(code: string) {
  sandbox?.dispose()
  sandbox = createSandbox(code)
  const { graph, errors } = await sandbox.run()
  expect(errors).toEqual([])
  const { nodes: live } = await sandbox.live()
  return { code, graph, live }
}

/**
 * Runs a document as plain files, with nothing of ours, and lets it play for a
 * while. Returns its errors.
 */
async function plain(document_: string, playing = 150): Promise<string[]> {
  const sections = Object.fromEntries(
    splitFiles(stripMeta(document_)).map((s) => [s.file, s.source]),
  )
  const iframe = document.createElement('iframe')
  const script = `
    const url = (text) => URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    onmessage = async ({ data: { sections: data, playing } }) => {
      const errors = [];
      addEventListener("error", (e) => errors.push(String(e.error ?? e.message)));
      addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
      const { addModule } = AudioWorklet.prototype;
      AudioWorklet.prototype.addModule = function (name) {
        return addModule.call(this, url(data[name]));
      };
      await import(url(data["index.js"])).catch((e) => errors.push(String(e)));
      const active = navigator.userActivation.hasBeenActive;
      setTimeout(() => parent.postMessage({ errors, active }, "*"), playing);
    };`
  iframe.srcdoc = `<script type="module">${script}</script>`
  await new Promise((r) => {
    iframe.addEventListener('load', r, { once: true })
    document.body.append(iframe)
  })
  // a click inside, so audio runs and time passes as it does for a user
  await userEvent.click(iframe)
  const answer = new Promise<{ errors: string[]; active: boolean }>((resolve) => {
    const listen = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return
      removeEventListener('message', listen)
      resolve(event.data)
    }
    addEventListener('message', listen)
  })
  iframe.contentWindow!.postMessage({ sections, playing }, '*')
  const { errors, active } = await answer
  expect(active, 'the plain page was not clicked').toBe(true)
  iframe.remove()
  return errors
}

type Document = Awaited<ReturnType<typeof open>>

/** Runs from a click, so that the audio clock runs and voices play. */
async function play(code: string) {
  const on = await fromClick(() => open(code))
  await sleep(2500)
  on.graph = (await sandbox!.snapshot()).graph
  return on
}
const value = async (node: string, param: string) =>
  (await sandbox!.live()).nodes[node]!.params[param]!.value
const made = async (node: string) => (await sandbox!.live()).nodes[node]!.created

/** The worklet file of a document. */
const worklet = (code: string) => code.slice(code.indexOf('/// noise-processor.js'))

const edit = ({ code, graph }: { code: string; graph: Graph }, command: Edit) =>
  applyChanges(code, editChanges(code, graph, command))

/** The edited text, or why it was refused. */
const attempt = (on: Document, command: Edit): { code?: string; reason?: string } => {
  try {
    return { code: edit(on, command) }
  } catch (error) {
    // a refusal, not a crash of ours
    expect((error as Error).name, String((error as Error).stack)).toBe('Error')
    return { reason: (error as Error).message }
  }
}

const params = (live: Record<string, NodeLive>, graph: Graph) =>
  graph.nodes.flatMap((node) =>
    Object.keys(live[node.id]?.params ?? {}).map((param) => ({ node: node.id, param })),
  )

/** Lines of `a` that are not in `b`, in order. */
function gone(a: string, b: string) {
  const left = b.split('\n')
  let at = 0
  return a.split('\n').filter((line) => {
    const found = left.indexOf(line, at)
    if (found >= 0) at = found + 1
    return found < 0
  })
}

/** Every disconnect and delete that is allowed runs. */
async function removals(on: Document, playing?: number) {
  const allowed = { disconnect: [] as string[], delete: [] as string[] }
  for (const [type, id, command] of [
    ...on.graph.edges.map((e) => ['disconnect', e.id, { type: 'disconnect', edge: e.id }] as const),
    ...on.graph.nodes.map((n) => ['delete', n.id, { type: 'delete', node: n.id }] as const),
  ]) {
    const { code } = attempt(on, command)
    if (code === undefined) continue
    allowed[type].push(id)
    // only lines were taken away, or a chain of connections was taken apart
    const written = gone(code, on.code).filter((line) => !line.includes('.connect('))
    expect(written, id).toEqual([])
    expect(await plain(code, playing), `${type} ${id}`).toEqual([])
  }
  return allowed
}

/** Every number found for a parameter can be changed. */
async function allValues(on: Document, change: (value: number) => number, playing?: number) {
  const fields = new Map<number, Field>()
  const added: Edit[] = []
  for (const { node, param } of params(on.live, on.graph)) {
    const editing = paramEditing(on.code, on.graph, node, param)
    for (const field of [...(editing.main ? [editing.main] : []), ...editing.inputs])
      fields.set(field.start, field)
    if (editing.addable) added.push({ type: 'setParam', node, param, value: 0.5 })
  }
  const changes = [...fields.values()].flatMap((field) =>
    editChanges(on.code, on.graph, { type: 'set', field, value: change(field.value) }),
  )
  expect(await plain(applyChanges(on.code, changes), playing)).toEqual([])
  for (const command of added) expect(await plain(edit(on, command))).toEqual([])
  return fields.size + added.length
}

describe('edits on the fixtures', () => {
  // long enough for the schedulers to play voices and clean up after them
  const PLAYING = 1500

  test('the fixtures run as plain files to begin with', async () => {
    for (const name of ['modulation', 'voices', 'helper'])
      expect(await plain(examples[name]!, PLAYING), name).toEqual([])
  })

  test('modulation: values', async () => {
    const modulation = await open(examples.modulation!)
    const of = (node: string, param: string) =>
      paramEditing(modulation.code, modulation.graph, node, param)
    expect(of('osc', 'detune').main).toMatchObject({ value: 7 })
    expect(of('filter', 'Q')).toMatchObject({ main: { value: 6 }, live: true })
    expect(of('subOsc', 'detune')).toMatchObject({ addable: true })

    const next = edit(modulation, { type: 'set', field: of('osc', 'detune').main!, value: -12.5 })
    expect(next).toBe(modulation.code.replace('detune.value = 7', 'detune.value = -12.5'))
    expect(await allValues(modulation, (v) => v * 1.5)).toBeGreaterThan(10)
    await allValues(modulation, (v) => -Math.abs(v) - 1)
  })

  test('a new value is heard at once, and links stay right without a new run', async () => {
    // from a click, so that the audio clock runs and the ramp happens
    const modulation = await fromClick(() => open(examples.modulation!))
    const q = paramEditing(modulation.code, modulation.graph, 'filter', 'Q').main!
    await sandbox!.setParam('subGain', 'gain', 0.9)
    await sleep(200)
    const { nodes } = await sandbox!.live()
    expect((await sandbox!.snapshot()).contexts.map((c) => c.state)).toEqual(['running'])
    expect(nodes.subGain!.params.gain!.value).toBeCloseTo(0.9)
    // our own change is not taken for automation in the code
    const after = await sandbox!.snapshot()
    expect(after.graph.nodes.find((n) => n.id === 'subGain')!.params.gain!.calls).toEqual({
      value: 1,
    })

    // longer numbers shift everything behind them
    const next = edit(modulation, { type: 'set', field: q, value: 6.125 })
    const { graph } = sandbox!.update(next)!
    const analyser = graph.nodes.find((n) => n.id === 'analyser')!.source!
    expect(next.slice(analyser.start, analyser.end)).toBe('ctx.createAnalyser()')
    expect((await sandbox!.snapshot()).graph).toEqual(graph)
    // set once at the start, so the code won't read it again
    expect(await sandbox!.update(modulation.code)!.heard).toBe(false)
    expect(sandbox!.update(next)).toBeDefined()
    // a metadata block is no reason to run again, a new node is
    const moved = edit({ code: next, graph }, { type: 'move', positions: { lfo: { x: 1, y: 2 } } })
    expect(sandbox!.update(moved)).toBeDefined()
    expect(sandbox!.update(edit(modulation, { type: 'add', nodeType: 'GainNode' }))).toBeUndefined()
  })

  test('voices: a voice is changed while the beat goes on', async () => {
    const voices = await play(examples.voices!)
    const { main } = paramEditing(voices.code, voices.graph, 'playHat/high', 'frequency')
    const rate = async () => {
      const before = await made('playHat/high')
      await sleep(3000)
      return ((await made('playHat/high')) - before) / 3
    }

    // while dragging: heard by the next hit, the document is as it was
    await sandbox!.preview(main!.start, 3000)
    await sleep(700)
    expect(await value('playHat/high', 'frequency')).toBe(3000)

    const next = edit(voices, { type: 'set', field: main!, value: 5000 })
    const before = await made('playHat/high')
    expect(await sandbox!.update(next)!.heard).toBe(true)
    await sleep(700)
    expect(await value('playHat/high', 'frequency')).toBe(5000)
    // the same run: counting went on, in time
    expect(await made('playHat/high')).toBeGreaterThan(before)
    expect(Math.abs((await rate()) - 4)).toBeLessThan(0.8)
    expect((await sandbox!.snapshot()).errors).toEqual([])
  })

  test('helper: numbers in functions are heard, constants of the top level are not', async () => {
    const helper = await play(examples.helper!)
    const drive = paramEditing(helper.code, helper.graph, 'driveGain', 'gain').inputs
    // `driveGain.gain.setValueAtTime(1 + p.drive * p.drive * 15, when)`
    const fifteen = drive.find((f) => f.value === 15)!
    const heard = edit(helper, { type: 'set', field: fifteen, value: 40 })
    const first = sandbox!.update(heard)!
    expect(await first.heard).toBe(true)
    await sleep(1500)
    expect(await value('driveGain', 'gain')).toBeCloseTo(1 + 0.25 * 0.25 * 40)

    const master = paramEditing(heard, first.graph, 'master', 'gain').inputs
    const level = master.find((f) => f.constant === 'MASTER_LEVEL')!
    const unheard = edit(
      { code: heard, graph: first.graph },
      { type: 'set', field: level, value: 0.3 },
    )
    expect(await sandbox!.update(unheard)!.heard).toBe(false)
  })

  test('properties: listed, offered values are taken, bad ones are refused', async () => {
    const types = ['Oscillator', 'BiquadFilter', 'WaveShaper', 'Panner', 'Analyser']
    const document_ = await open(
      [
        'const ctx = new AudioContext();',
        ...types.map((t, i) => `const n${i} = new ${t}Node(ctx);`),
        'const player = new AudioBufferSourceNode(ctx);',
        'const wave = new OscillatorNode(ctx);',
        'wave.setPeriodicWave(new PeriodicWave(ctx, { real: [0, 1] }));',
      ].join('\n'),
    )
    const { graph, live } = document_
    expect(live.player!.settings.buffer).toEqual({ data: 'AudioBuffer, not set' })
    expect(live.n2!.settings.curve).toEqual({ data: 'Float32Array, not set' })
    expect(live.wave!.settings.type).toEqual({ data: 'PeriodicWave' })

    for (const { id, type } of graph.nodes) {
      for (const [prop, setting] of Object.entries(live[id]?.settings ?? {})) {
        if (setting.value === undefined) continue
        const choices = choicesOf(type, prop)
        // every string has its choices
        if (typeof setting.value === 'string') expect(choices).toContain(setting.value)
        for (const value of choices ?? []) {
          // a panner allows no "max"
          if (type === 'PannerNode' && value === 'max') continue
          expect(await sandbox!.setProp(id, prop, value, true)).toBeUndefined()
          expect((await sandbox!.live()).nodes[id]!.settings[prop]).toEqual({ value })
        }
      }
    }
    expect(await sandbox!.setProp('n4', 'fftSize', 100, true)).toContain('power of two')
    expect(await sandbox!.setProp('n4', 'fftSize', 64, false)).toBeUndefined()
    expect((await sandbox!.live()).nodes.n4!.settings.fftSize).toEqual({ value: 2048 })

    const changed = edit(document_, { type: 'setProp', node: 'n0', prop: 'type', value: 'square' })
    expect(await plain(changed)).toEqual([])
  })

  test('modulation: new nodes and connections', async () => {
    let on = await open(examples.modulation!)
    for (const nodeType of nodeTypes) {
      const next = edit(on, { type: 'add', nodeType })
      expect(next.startsWith(on.code.trimEnd()), nodeType).toBe(true)
      expect(await plain(next), nodeType).toEqual([])
      on = await open(next)
    }
    expect(on.graph.nodes).toHaveLength(12 + nodeTypes.length)
    for (const command of [
      { type: 'connect', from: 'filter', to: 'gain' },
      { type: 'connect', from: 'gain', to: 'destination' },
      { type: 'connect', from: 'osc', to: 'gain', param: 'gain' },
    ] as const) {
      const next = edit(on, command)
      expect(gone(on.code, next)).toEqual([])
      expect(await plain(next)).toEqual([])
      on = await open(next)
    }
    expect(on.graph.edges).toHaveLength(17)

    expect(attempt(on, { type: 'connect', from: 'filter', to: 'osc' }).reason).toContain('no input')
    expect(attempt(on, { type: 'connect', from: 'destination', to: 'gain' }).reason).toContain(
      'no output',
    )
    expect(attempt(on, { type: 'connect', from: 'filter', to: 'gain' }).reason).toBe(
      'already connected',
    )
  })

  test('modulation: everything but the destination can be removed', async () => {
    const modulation = await open(examples.modulation!)
    const allowed = await removals(modulation)
    expect(allowed.disconnect).toHaveLength(14)
    expect(allowed.delete).toHaveLength(8)
    const next = edit(modulation, { type: 'delete', node: 'filter' })
    expect(gone(modulation.code, next)).toEqual([
      'const filter = ctx.createBiquadFilter()',
      'filter.frequency.value = 600',
      'filter.Q.value = 6',
      'osc.connect(filter)',
      'subGain.connect(filter)',
      'lfoDepth.connect(filter.frequency)',
      'filter.connect(delay)',
      'filter.connect(master)',
    ])
  })

  test('voices: voices are templates, and mostly read-only to remove', async () => {
    const voices = await open(examples.voices!)
    await sleep(800)
    voices.graph = (await sandbox!.snapshot()).graph
    const of = (node: string, param: string) => paramEditing(voices.code, voices.graph, node, param)
    expect(of('bus', 'gain')).toMatchObject({ main: { value: 0.7 }, live: true })
    expect(of('playHat/high', 'frequency').main).toMatchObject({ value: 7000 })
    const pitch = of('playKick/osc', 'frequency')
    expect(pitch.reason).toBe('driven by automation')
    expect(pitch.inputs.map((f) => f.value)).toEqual([150, 45, 0.12])
    const ramp = pitch.inputs.find((f) => f.value === 45)!
    expect(attempt(voices, { type: 'set', field: ramp, value: 0 }).reason).toContain('reach 0')

    expect(await removals(voices, PLAYING)).toEqual({
      disconnect: ['bus>destination'],
      delete: [],
    })
    expect(attempt(voices, { type: 'delete', node: 'bus' }).reason).toContain('also used on line')
    expect(attempt(voices, { type: 'delete', node: 'playHat/env' }).reason).toContain('playHat()')
    await allValues(voices, (v) => v * 1.5, PLAYING)

    const next = edit(voices, { type: 'add', nodeType: 'OscillatorNode' })
    // `noise` is a buffer, not a node, and its name is not taken twice
    expect(await plain(next)).toEqual([])
  })

  test('helper: constants, automation, and a second file that stays untouched', async () => {
    const helper = await open(examples.helper!)
    const master = paramEditing(helper.code, helper.graph, 'master', 'gain')
    expect(master.reason).toBe('driven by automation')
    expect(master.inputs.find((f) => f.constant === 'MASTER_LEVEL')!.affects).toHaveLength(2)
    await allValues(helper, (v) => v * 1.1, PLAYING)
    const allowed = await removals(helper, PLAYING)
    expect(allowed.disconnect).toContain('noise>noiseFilter')

    const added = edit(helper, { type: 'add', nodeType: 'GainNode' })
    expect(worklet(added)).toBe(worklet(helper.code))
    expect(await plain(added)).toEqual([])

    // the block goes to the end of the file, and does not become part of the worklet
    const moved = edit(helper, { type: 'move', positions: { master: { x: 10.4, y: 20 } } })
    expect(moved.startsWith(helper.code)).toBe(true)
    expect(splitFiles(stripMeta(moved)).at(-1)!.source).not.toContain('@wada')
    // places in 3D are no more part of the code, in either block
    const placed = edit({ ...helper, code: moved }, { type: 'place', cells: { master: [1, 0] } })
    expect(splitFiles(stripMeta(placed))).toEqual(splitFiles(stripMeta(moved)))
    expect(splitFiles(stripMeta(placed)).at(-1)!.source.trim()).toBe(
      splitFiles(helper.code).at(-1)!.source.trim(),
    )
    expect(await plain(moved)).toEqual([])
    expect((await open(moved)).graph.nodes).toHaveLength(helper.graph.nodes.length)
  })

  // whatever else is there: every edit is made or refused, and what is made runs
  const others = Object.keys(examples).filter(
    (name) => !['modulation', 'voices', 'helper', 'tone', 'undertone'].includes(name),
  )
  test.each(others)(
    '%s: every edit',
    async (name) => {
      const on = await open(examples[name]!)
      await sleep(500)
      on.graph = (await sandbox!.snapshot()).graph
      expect(await plain(on.code, PLAYING)).toEqual([])
      await allValues(on, (v) => v * 1.1, PLAYING)
      await removals(on)
      const { code } = attempt(on, { type: 'add', nodeType: 'GainNode' })
      if (code) expect(await plain(code)).toEqual([])
    },
    120_000,
  )

  // these load libraries from the net, which a plain page here is not set up for
  test.each(['tone', 'undertone'].filter((name) => examples[name]))(
    '%s: edits are made or refused',
    async (name) => {
      sandbox?.dispose()
      sandbox = createSandbox(examples[name]!)
      await sandbox.run()
      await sleep(1000)
      const { graph } = await sandbox.snapshot()
      const { nodes: live } = await sandbox.live()
      const on = { code: examples[name]!, graph, live }
      for (const { node, param } of params(live, graph)) paramEditing(on.code, graph, node, param)
      for (const edge of graph.edges) attempt(on, { type: 'disconnect', edge: edge.id })
      for (const node of graph.nodes) attempt(on, { type: 'delete', node: node.id })
      attempt(on, { type: 'add', nodeType: 'GainNode' })
    },
  )
})
