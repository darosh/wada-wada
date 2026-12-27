// A Jig (examples/test/external-jig.js): a plugin that is a URL, in the sandbox under its CSP, as nodes of
// the graph that are shown as modules, with sound from them. It loads the plugins from strandz.it.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import jig from '../../../../examples/test/external-jig.js?raw'
import { unknownRequests, createSandbox, parsePolicy } from '../../src/index.ts'
import { fromClick } from './click.ts'

const once = parsePolicy('https://strandz.it/jig-essentials/\n').lines

test('the host of the plugins is in the defaults, and without it the example asks for it, and for nothing else', () => {
  expect(unknownRequests(jig)).toEqual([])
  const without = parsePolicy('https://cdn.jsdelivr.net/npm/\n').lines
  expect(unknownRequests(jig, without).map((r) => r.url)).toEqual([
    'https://strandz.it/jig-essentials/plugins/jigmelgen/',
    'https://strandz.it/jig-essentials/plugins/jigstring/',
    'https://strandz.it/jig-essentials/plugins/jigdelay/',
  ])
  expect(unknownRequests(jig, without, once)).toEqual([])
})

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

test('in the sandbox iframe, three Jigs are modules of the graph, and the melody that one sends is what the other plays', async () => {
  sandbox = createSandbox(jig, { once })
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () => {
      const now = await sandbox!.live()
      expect(now.contexts[0]?.state).toBe('running')
      expect(now.levels[0]).toBeGreaterThan(0.001)
    },
    { timeout: 20000 },
  )
  const { graph } = await sandbox.snapshot()
  console.log(
    JSON.stringify(graph.nodes.map((n) => [n.id, n.type, n.wam])),
    JSON.stringify(graph.edges),
  )
  const modules = graph.nodes.filter((n) => n.wam)
  expect(modules).toHaveLength(3)
  // the node that keeps the generator running is not shown
  expect(graph.nodes.some((n) => n.type === 'ConstantSourceNode')).toBe(false)
  const { nodes } = await sandbox.live([])
  const delay = modules.map((m) => nodes[m.id]!.params).find((p) => 'feedback' in p)!
  expect(delay.mode).toMatchObject({
    type: 'choice',
    value: 1,
    choices: ['Stereo', 'Ping-pong', 'Mono'],
  })
  expect(delay.time_ms).toMatchObject({ units: 'ms', min: 1, max: 4000 })
  expect(delay.mix).toMatchObject({ value: 40 })
  // what takes MIDI and what sends it have ports for notes, and the melody to the strings is a cable of them, from its line
  expect(modules.map((m) => m.midi)).toEqual([
    { in: true, out: true },
    { in: true, out: false },
    { in: false, out: false },
  ])
  const notes = graph.edges.filter((e) => e.id.endsWith('@midi'))
  expect(notes).toHaveLength(1)
  expect(notes[0]).toMatchObject({ outPort: 'out:note', inPort: 'in:note' })
  expect(notes[0]!.sources).toHaveLength(1)
  expect(jig.slice(notes[0]!.sources[0]!.start, notes[0]!.sources[0]!.end)).toBe(
    'melody.connectMidi(strings)',
  )
  // the sweep is connected to a parameter, and not to a node
  expect(graph.edges.some((e) => e.param === 'feedback')).toBe(true)
})

test('the editor of a Jig is made in a frame of its own, and tells its size when it has been told the parameters', async () => {
  sandbox = createSandbox(jig, { once })
  await fromClick(() => sandbox!.run())
  let id = ''
  await vi.waitFor(
    async () => {
      const { graph } = await sandbox!.snapshot()
      const { nodes } = await sandbox!.live([])
      id = graph.nodes.find((n) => n.wam && 'feedback' in (nodes[n.id]?.params ?? {}))?.id ?? ''
      expect(id).not.toBe('')
    },
    { timeout: 20000 },
  )
  expect(await sandbox!.gui(id, true)).toBeUndefined()
  // 160 is the height before the page has said what it needs
  await vi.waitFor(
    async () => {
      const { gui } = await sandbox!.live([])
      expect(gui?.height).toBeGreaterThan(200)
    },
    { timeout: 15000 },
  )
  console.log(JSON.stringify((await sandbox!.live([])).gui))
})

test('the colours that the app gives are the custom properties of the page of the frame', async () => {
  sandbox = createSandbox(
    `throw new Error('seen:' + getComputedStyle(document.documentElement).getPropertyValue('--text'))\n`,
    { vars: { '--text': '#123456', color: 'red' } },
  )
  const state = await fromClick(() => sandbox!.run())
  expect(JSON.stringify(state.errors)).toContain('seen:#123456')
})

test('what a plugin sends as MIDI is told to the app by its node, a moment before it is heard, and the app can send to a plugin that takes it', async () => {
  sandbox = createSandbox(jig, { once })
  await fromClick(() => sandbox!.run())
  const sent: { node: string; at: number; bytes: number[] }[] = []
  await vi.waitFor(
    async () => {
      sent.push(...(await sandbox!.live()).midi)
      expect(sent.length).toBeGreaterThan(2)
    },
    { timeout: 20000 },
  )
  const { graph } = await sandbox!.snapshot()
  const melody = graph.nodes.find((n) => n.midi?.out)!
  const strings = graph.nodes.find((n) => n.midi?.in && !n.midi.out)!
  expect(sent.every((m) => m.node === melody.id)).toBe(true)
  expect(sent.some((m) => (m.bytes[0]! & 0xf0) === 0x90)).toBe(true)
  // on the clock of the system, as the notes of a sequence are
  expect(Math.abs(sent[0]!.at - (performance.timeOrigin + performance.now()))).toBeLessThan(60_000)
  // to a plugin that takes none, and to a node that is none, nothing is done and nothing fails
  const delay = graph.nodes.find((n) => n.wam && !n.midi?.in)!
  await sandbox!.sendMidi(delay.id, [0x90, 60, 100])
  await sandbox!.sendMidi('nothing', [0x90, 60, 100])
  await sandbox!.sendMidi(strings.id, [0x90, 60, 100])
  expect((await sandbox!.snapshot()).errors).toEqual([])
})

test('the window of a plugin has parts that are shown and hidden, a plugin takes the place of another without a gap, and the information is a table', async () => {
  sandbox = createSandbox(jig, { once, runTimeout: 30000 })
  await fromClick(() => sandbox!.run())
  const { graph } = await sandbox!.snapshot()
  const modules = graph.nodes.filter((n) => n.wam)
  const delay = modules.find((m) => m.midi?.in === false)!
  const strings = modules.find((m) => m.midi?.in && !m.midi.out)!
  expect(await sandbox!.gui(delay.id, true)).toBeUndefined()
  // what is made of the ports and the editor of the plugin are two parts, both shown
  const parts = async () => (await sandbox!.live()).gui
  await vi.waitFor(async () => expect((await parts())?.parts).toHaveLength(2), { timeout: 10000 })
  const both = (await parts())!
  expect(both.parts).toEqual([
    { id: 'params', label: 'Params', on: true },
    { id: 'editor', label: 'GUI', on: true },
  ])
  expect(both.exclusive).toBeUndefined()
  await sandbox!.guiPart('params', false)
  await vi.waitFor(async () => expect((await parts())!.height).toBeLessThan(both.height))
  const alone = (await parts())!.height
  expect((await parts())!.parts!.map((p) => p.on)).toEqual([false, true])
  // one is always shown: hiding the only one shown shows the other in its place
  await sandbox!.guiPart('editor', false)
  await vi.waitFor(async () =>
    expect((await parts())!.parts!.map((p) => p.on)).toEqual([true, false]),
  )
  await sandbox!.guiPart('editor', true)
  await vi.waitFor(async () => expect((await parts())!.height).toBeGreaterThan(alone))
  // another plugin takes the place: the size of the window is never nothing between the two
  const heights: (string | undefined)[] = []
  const watching = setInterval(async () => heights.push((await parts())?.key), 5)
  expect(await sandbox!.gui(strings.id, true)).toBeUndefined()
  await vi.waitFor(async () => expect((await parts())?.key).not.toBe(both.key))
  clearInterval(watching)
  expect(heights.every((key) => key !== undefined)).toBe(true)
  // the panel of a plugin without an editor is a part alone: no buttons for it
  expect((await parts())!.parts).toBeUndefined()
  // the information
  const rows = Object.fromEntries(await sandbox!.info(strings.id))
  expect(rows).toMatchObject({ Name: 'JigString', Vendor: 'danja', Licence: 'MIT' })
  expect(rows.Roles).toContain('Instrument')
  // what is shown is for every plugin: hidden for one, it is hidden for the next that has it, and when a plugin has only the
  // part that is hidden, it is shown
  await sandbox!.gui(delay.id, true)
  await vi.waitFor(async () => expect((await parts())?.key).toBe(both.key))
  await sandbox!.guiPart('params', false)
  await sandbox!.gui(strings.id, true)
  await vi.waitFor(async () => expect((await parts())?.key).not.toBe(both.key))
  expect((await parts())!.height).toBeGreaterThan(100)
  await sandbox!.gui(delay.id, true)
  await vi.waitFor(async () => expect((await parts())?.parts).toHaveLength(2))
  expect((await parts())!.parts!.map((p) => p.on)).toEqual([false, true])
})
