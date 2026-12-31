// What the frame makes of a recorder of the code: a node of its own, its state, its takes sent to the page.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox, type TakeEvent } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const PATCH = (take: string) => `
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
osc.connect(ctx.destination);
osc.start();
const rec = recorder(ctx, osc);
${take}
`

/** Runs a patch from a click, listening for the takes before the code runs. */
async function start(code: string, recorders?: boolean) {
  const takes: TakeEvent[] = []
  const snapshot = await fromClick(() => {
    sandbox = createSandbox(code, { recorders })
    sandbox.onTake((t) => takes.push(t))
    return sandbox.run()
  })
  return { takes, snapshot }
}

/** The graph node of the recorder, once the worklet is there. */
async function recorderNode() {
  let found: { id: string; type: string } | undefined
  await vi.waitFor(async () => {
    const { graph } = await sandbox!.snapshot()
    found = graph.nodes.find((n) => n.type === 'Recorder')
    expect(found).toBeDefined()
  })
  return found!
}

test('a recorder is a node of type Recorder, and nothing else of it is in the graph', async () => {
  await start(PATCH(''))
  const node = await recorderNode()
  const { graph } = await sandbox!.snapshot()
  expect(graph.nodes.map((n) => n.type)).not.toContain('ConstantSourceNode')
  expect(graph.edges.some((e) => e.to === node.id)).toBe(true)
})

test('its live info says the takes that are on', async () => {
  await start(PATCH(`rec.start('x')`))
  const node = await recorderNode()
  await vi.waitFor(async () =>
    expect((await sandbox!.live()).nodes[node.id]?.recorder).toEqual({ open: ['x'] }),
  )
})

test('a finished take is sent to the page as it ends, with its blocks', async () => {
  const { takes } = await start(
    PATCH(`rec.record('k', { at: ctx.currentTime + 0.2, seconds: 0.25 })`),
  )
  await vi.waitFor(() => expect(takes).toHaveLength(1))
  const [take] = takes
  expect(take!.event).toBe('take')
  expect(take!.name).toBe('k')
  expect(take!.frames).toBe(Math.round(0.25 * take!.rate))
  expect(take!.blocks.reduce((n, b) => n + b.length, 0)).toBe(take!.frames * 2)
  expect(take!.key).toBe(
    (await sandbox!.snapshot()).graph.nodes.find((n) => n.type === 'Recorder')!.key,
  )
})

test('the page starts a take by name and ends it, and is told why when none is on', async () => {
  const { takes } = await start(PATCH(''))
  const node = await recorderNode()
  expect(await sandbox!.recorderTake(node.id, 'stop')).toBe('no take is on')
  expect(await sandbox!.recorderTake(node.id, 'start', 'ui')).toBeUndefined()
  await new Promise((r) => setTimeout(r, 100))
  expect(await sandbox!.recorderTake(node.id, 'stop')).toBeUndefined()
  await vi.waitFor(() => expect(takes.map((t) => t.name)).toEqual(['ui']))
})

test('a take that is on when the sandbox is left is sent first', async () => {
  const { takes } = await start(PATCH(`rec.start('open')`))
  await recorderNode()
  await new Promise((r) => setTimeout(r, 100))
  sandbox!.dispose()
  await vi.waitFor(() => expect(takes.map((t) => t.name)).toEqual(['open']))
})

test('two recorders of one code are two nodes, each with its own takes', async () => {
  const { takes } = await start(`
import { recorder } from "@wada-wada/runtime";
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 440 });
osc.connect(ctx.destination);
osc.start();
const a = recorder(ctx, osc);
const b = recorder(ctx, osc);
a.start('first');
`)
  await vi.waitFor(async () => {
    const { graph } = await sandbox!.snapshot()
    expect(graph.nodes.filter((n) => n.type === 'Recorder')).toHaveLength(2)
  })
  const { graph } = await sandbox!.snapshot()
  const [x, y] = graph.nodes.filter((n) => n.type === 'Recorder')
  expect(x!.key).not.toBe(y!.key)
  await vi.waitFor(async () => {
    const { nodes } = await sandbox!.live()
    expect(
      [nodes[x!.id]?.recorder?.open, nodes[y!.id]?.recorder?.open].toSorted((a, b) =>
        String(a).localeCompare(String(b)),
      ),
    ).toEqual([[], ['first']])
  })
  expect(takes).toEqual([])
})

test('recorders that are switched off make no take, by a click either, and on again they do', async () => {
  const { takes } = await start(PATCH(`rec.record('quiet', { seconds: 0.1 })`), false)
  const node = await recorderNode()
  await new Promise((r) => setTimeout(r, 600))
  expect(takes).toEqual([])
  expect((await sandbox!.live()).nodes[node.id]?.recorder).toEqual({ open: [] })
  expect(await sandbox!.recorderTake(node.id, 'start', 'ui')).toMatch(/off/)
  await sandbox!.setRecorders(true)
  expect(await sandbox!.recorderTake(node.id, 'start', 'ui')).toBeUndefined()
  await new Promise((r) => setTimeout(r, 100))
  await sandbox!.recorderTake(node.id, 'stop')
  await vi.waitFor(() => expect(takes.map((t) => t.name)).toEqual(['ui']))
  await sandbox!.setRecorders(false)
  expect(await sandbox!.recorderTake(node.id, 'start')).toMatch(/off/)
})
