// A Web Audio Module (examples/external-wam.js): a WamNode among the nodes, and sound from it.
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vite-plus/test'
import loudness from 'virtual:wada-loudness'
import wam from '../../../../examples/external-wam.js?raw'
import { applyChanges, editChanges, wiringReason } from '@wada-wada/graph'
import { createSandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'
import { connect, live, reset, run } from './frame-harness.ts'

/** The example without what needs the library of the app, which the harness without a frame cannot load. */
const plain = wam
  .replace(
    "import { wamParam } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'\n",
    '',
  )
  .replace(/const speed = wamParam[\s\S]*?sweep\.start\(\)\n/, '')
beforeAll(() => connect())
afterEach(async () => {
  await reset()
})
afterAll(async () => {
  await reset()
})

test('a synth and an effect as WAMs are in the graph and make sound', async () => {
  const state = await fromClick(() => run(plain, { warmup: false, meter: loudness }))
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () => {
      const now = await live()
      expect(now.contexts[0]?.state).toBe('running')
      expect(now.levels[0]).toBeGreaterThan(0.01)
    },
    { timeout: 15000 },
  )
  const types = state.report.nodes.map((n) => n.type)
  console.log(JSON.stringify(types), JSON.stringify(state.report.edges ?? state.report))
  expect(
    types.filter((t) => t === 'SynthNode' || t === 'TremoloNode' || t === 'AudioWorkletNode')
      .length,
  ).toBeGreaterThanOrEqual(2)
})

// the frame of the app, with its content security policy: scripts from blob: and two CDNs only
test('in the sandbox iframe, under its CSP, the WAMs run too', async () => {
  const sandbox = createSandbox(wam)
  const state = await fromClick(() => sandbox.run())
  try {
    expect(state.errors).toEqual([])
    await vi.waitFor(
      async () => {
        const now = await sandbox.live()
        expect(now.contexts[0]?.state).toBe('running')
        expect(now.levels[0]).toBeGreaterThan(0.01)
      },
      { timeout: 15000 },
    )
  } finally {
    sandbox.dispose()
  }
})

const stateOf = (values: Record<string, number>) =>
  JSON.stringify({
    parameterValues: Object.fromEntries(
      Object.entries(values).map(([id, value]) => [id, { id, value, normalized: false }]),
    ),
  })

test('the parameters of the modules are typed, and the state that the code sets is restored', async () => {
  const code = wam
    .replace(
      'const synth = await SynthModule.createInstance(groupId, ctx)\n',
      `const synth = await SynthModule.createInstance(groupId, ctx)\nawait synth.audioNode.setState(${stateOf({ wave: 2, cutoff: 600 })})\n`,
    )
    .replace(
      'const tremolo = await TremoloModule.createInstance(groupId, ctx)\n',
      `const tremolo = await TremoloModule.createInstance(groupId, ctx)\nawait tremolo.audioNode.setState(${stateOf({ depth: 1, speed: 10 })})\n`,
    )
  const sandbox = createSandbox(code)
  try {
    const state = await fromClick(() => sandbox.run())
    expect(state.errors).toEqual([])
    const { graph } = await sandbox.snapshot()
    const idOf = (type: string) => graph.nodes.find((n) => n.type === type)!.id
    await vi.waitFor(
      async () => {
        const { nodes } = await sandbox.live([])
        const synth = nodes[idOf('SynthNode')]!.params
        const tremolo = nodes[idOf('TremoloNode')]!.params
        expect(synth.wave).toMatchObject({
          type: 'choice',
          value: 2,
          choices: ['sine', 'triangle', 'saw', 'square'],
        })
        expect(synth.cutoff).toMatchObject({ type: 'float', value: 600, units: 'Hz' })
        expect(tremolo.depth).toMatchObject({ type: 'float', value: 1 })
        // the speed is the one that the LFO sweeps: the unit is what is checked of it
        expect(tremolo.speed).toMatchObject({ units: 'Hz' })
      },
      { timeout: 15000 },
    )
  } finally {
    sandbox.dispose()
  }
}, 40_000)

/** The line of a text in the example. */
const line = (text: string) => wam.slice(0, wam.indexOf(text)).split('\n').length

test('a module is from the line that makes it, also when its class is in the code', async () => {
  const sandbox = createSandbox(wam)
  try {
    await fromClick(() => sandbox.run())
    const { graph } = await sandbox.snapshot()
    for (const [type, call] of [
      ['SynthNode', 'SynthModule.createInstance'],
      ['TremoloNode', 'TremoloModule.createInstance'],
    ] as const) {
      const source = graph.nodes.find((n) => n.type === type)!.source!
      expect(wam.slice(0, source.start).split('\n').length).toBe(line(call))
    }
  } finally {
    sandbox.dispose()
  }
}, 40_000)

/** The parameters of the synth, after the code gave it a state, or set some of them. */
async function synthParams(
  setState: string,
  then?: (id: string, sb: ReturnType<typeof createSandbox>) => Promise<void>,
) {
  const code = wam.replace(
    'const synth = await SynthModule.createInstance(groupId, ctx)\n',
    `const synth = await SynthModule.createInstance(groupId, ctx)\n${setState}\n`,
  )
  const sandbox = createSandbox(code)
  try {
    const state = await fromClick(() => sandbox.run())
    expect(state.errors).toEqual([])
    const { graph } = await sandbox.snapshot()
    const id = graph.nodes.find((n) => n.type === 'SynthNode')!.id
    await then?.(id, sandbox)
    return { id, sandbox, read: async () => (await sandbox.live([])).nodes[id]!.params }
  } catch (error) {
    sandbox.dispose()
    throw error
  }
}

test('a preset is a parameter: it sets the values that are its own, and what comes with it goes over them', async () => {
  const chosen = await synthParams(`await synth.audioNode.setState(${stateOf({ preset: 1 })})`)
  try {
    await vi.waitFor(
      async () => {
        const p = await chosen.read()
        expect(p.preset).toMatchObject({ type: 'choice', value: 1 })
        expect(p.preset!.choices).toEqual(['Sine, open', 'Saw, dark', 'Square, mid', 'edited'])
        expect([p.wave!.value, p.cutoff!.value]).toEqual([2, 600])
      },
      { timeout: 15000 },
    )
  } finally {
    chosen.sandbox.dispose()
  }
  // the preset is last in what is given, and still goes first: the cutoff is the one that was given
  const edited = await synthParams(
    `await synth.audioNode.setState(${stateOf({ cutoff: 1000, preset: 1 })})`,
  )
  try {
    await vi.waitFor(
      async () => {
        const p = await edited.read()
        expect([p.preset!.value, p.wave!.value, p.cutoff!.value]).toEqual([3, 2, 1000])
      },
      { timeout: 15000 },
    )
  } finally {
    edited.sandbox.dispose()
  }
}, 60_000)

test('a value set by itself makes the preset edited, and the values of one make it that preset', async () => {
  const run = await synthParams('', async (id, sandbox) => {
    // the module is asked for its parameters first: one that is not known is not set
    await vi.waitFor(
      async () => expect((await sandbox.live([])).nodes[id]?.params.cutoff).toBeDefined(),
      {
        timeout: 15000,
      },
    )
    await sandbox.setParam(id, 'cutoff', 700)
  })
  try {
    await vi.waitFor(async () => expect((await run.read()).preset!.value).toBe(3), {
      timeout: 15000,
    })
    await run.sandbox.setParam(run.id, 'preset', 2)
    await vi.waitFor(
      async () => {
        const p = await run.read()
        expect([p.preset!.value, p.wave!.value, p.cutoff!.value]).toEqual([2, 3, 1800])
      },
      { timeout: 15000 },
    )
  } finally {
    run.sandbox.dispose()
  }
}, 60_000)

/** What the tremolo's `speed` says over a time, once the code has run. */
async function speeds(code: string, seconds: number) {
  const sandbox = createSandbox(code)
  try {
    const state = await fromClick(() => sandbox.run())
    expect(state.errors).toEqual([])
    const { graph } = await sandbox.snapshot()
    const id = graph.nodes.find((n) => n.type === 'TremoloNode')!.id
    const seen: number[] = []
    const until = performance.now() + seconds * 1000
    while (performance.now() < until) {
      const value = (await sandbox.live([])).nodes[id]?.params.speed?.value
      if (value !== undefined) seen.push(value)
      await new Promise((r) => setTimeout(r, 100))
    }
    return seen
  } finally {
    sandbox.dispose()
  }
}

test('an LFO connected to wamParam moves the parameter of the module, around the value that is set', async () => {
  const all = await speeds(wam.replace('frequency: 0.2', 'frequency: 1'), 5)
  // the value that the module starts with is read until the LFO has taken the parameter over
  const seen = all.slice(
    Math.max(
      0,
      all.findIndex((v) => v >= 0.99),
    ),
  )
  // 3 Hz, and 2 up and down: a sweep that reaches over the half of it, and stays in its bounds
  expect(Math.max(...seen)).toBeGreaterThan(4)
  expect(Math.min(...seen)).toBeLessThan(2)
  expect(Math.max(...seen)).toBeLessThanOrEqual(5.01)
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(0.99)
}, 40_000)

test('what wamParam makes of a signal is held to the range of the parameter', async () => {
  const seen = await speeds(
    wam.replace('frequency: 0.2', 'frequency: 1').replace('{ gain: 2 }', '{ gain: 100 }'),
    4,
  )
  expect(Math.max(...seen)).toBe(12)
  expect(Math.min(...seen)).toBeCloseTo(0.1, 5)
}, 40_000)

test('in the graph, what is connected to wamParam is connected to the parameter, and its nodes are not there', async () => {
  const sandbox = createSandbox(wam)
  try {
    await fromClick(() => sandbox.run())
    const { graph } = await sandbox.snapshot()
    const tremolo = graph.nodes.find((n) => n.type === 'TremoloNode')!
    expect(graph.nodes.map((n) => n.type)).not.toContain('ConstantSourceNode')
    // the nodes are wired by cables in the editor too, wherever the code of the example is
    for (const node of graph.nodes)
      expect(wiringReason(wam, graph, node.id), node.id).toBeUndefined()
    expect(graph.nodes.map((n) => n.type)).not.toContain('AnalyserNode')
    const into = graph.edges.filter((e) => e.to === tremolo.id)
    expect(into.map((e) => e.param ?? '').toSorted()).toEqual(['', 'speed'])
    const sweep = into.find((e) => e.param === 'speed')!
    expect(graph.nodes.find((n) => n.id === sweep.from)?.type).toBe('GainNode')
  } finally {
    sandbox.dispose()
  }
}, 40_000)

test('a cable to the parameter of a module is written as wamParam, and runs as that', async () => {
  // the example without its own sweep, and with an LFO that is not connected to anything
  const bare = wam
    .replace(/const speed = wamParam[\s\S]*?sweep\.start\(\)\n/, '')
    .replace(
      "import { wamParam } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'\n",
      '',
    )
    .replace(
      '// Notes are `wam-midi` events',
      'const lfo = new OscillatorNode(ctx, { frequency: 1 })\nconst lfoDepth = new GainNode(ctx, { gain: 2 })\nlfo.connect(lfoDepth)\nlfo.start()\n\n// Notes are `wam-midi` events',
    )
  const first = createSandbox(bare)
  let written = ''
  try {
    await fromClick(() => first.run())
    const { graph } = await first.snapshot()
    const idOf = (type: string, variable?: string) =>
      graph.nodes.find((n) => n.type === type && (!variable || n.source?.variable === variable))!.id
    const edit = {
      type: 'connect',
      from: idOf('GainNode', 'lfoDepth'),
      to: idOf('TremoloNode'),
      param: 'speed',
    } as const
    // the module can be wired: nothing says why not
    expect(wiringReason(bare, graph, edit.to)).toBeUndefined()
    written = applyChanges(bare, editChanges(bare, graph, edit))
    // a second one to the same parameter is refused: they would be setting it against each other
    const again = createSandbox(written)
    try {
      await fromClick(() => again.run())
      const next = await again.snapshot()
      expect(() =>
        editChanges(written, next.graph, {
          ...edit,
          from: idOf('OscillatorNode', 'lfo'),
          to: next.graph.nodes.find((n) => n.type === 'TremoloNode')!.id,
        }),
      ).toThrow(/already moved/)
    } finally {
      again.dispose()
    }
  } finally {
    first.dispose()
  }
  expect(written).toContain('import { wamParam } from "@wada-wada/plugins"')
  expect(written).toContain('lfoDepth.connect(wamParam(tremolo.audioNode, "speed"));')
  const seen = await speeds(written, 5)
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(1)
}, 60_000)

import pulse from '../../../../examples/test/external-wam-transport.js?raw'

test('a module that follows a transport is silent while it is stopped, and clicks while it plays', async () => {
  const sandbox = createSandbox(pulse)
  const state = await fromClick(() => sandbox.run())
  try {
    expect(state.errors).toEqual([])
    const peak = async () => {
      let top = 0
      // a click is a few milliseconds long, and the level is a peak of a short time: it is asked for often, and for a few beats
      for (let i = 0; i < 80; i++) {
        top = Math.max(top, (await sandbox.live()).levels[0] ?? 0)
        await new Promise((r) => setTimeout(r, 30))
      }
      return top
    }
    await vi.waitFor(async () => expect((await sandbox.live()).transports.length).toBe(1), {
      timeout: 15000,
    })
    expect(await peak()).toBeGreaterThan(0.005)
    await sandbox.transport(0, 'stop')
    await new Promise((r) => setTimeout(r, 400))
    expect(await peak()).toBeLessThan(0.002)
    await sandbox.transport(0, 'play')
    expect(await peak()).toBeGreaterThan(0.005)
  } finally {
    sandbox.dispose()
  }
})
