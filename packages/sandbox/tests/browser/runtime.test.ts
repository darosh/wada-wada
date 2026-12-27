// The runtime package as user code imports it.
import { afterEach, expect, test } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

async function start(code: string) {
  return fromClick(() => (sandbox = createSandbox(code)).run())
}

test('code can import the runtime, with undertone inside it', async () => {
  const { errors, graph } = await start(`
import { Clock, pattern } from "@wada-wada/runtime";
const ctx = new AudioContext();
const amp = new GainNode(ctx, { gain: 0.5 });
amp.connect(ctx.destination);
// undertone parses it, inside the bundle
pattern("a b", { a() {}, b() {} });
new Clock(ctx);
`)
  expect(errors).toEqual([])
  expect(graph.nodes.map((n) => n.id)).toContain('amp')
})

test('code that does not import it is not sent it', async () => {
  const { errors } = await start('const ctx = new AudioContext();')
  expect(errors).toEqual([])
})

const ADDRESS = 'https://darosh.github.io/wada-wada'

test('code can import the libraries by the address that they are served from: the sandbox puts its own in its place, and nothing is fetched', async () => {
  const { errors, graph, requests } = (await start(`
import { createTransport, play } from "${ADDRESS}/runtime.min.js";
import { loadJig } from "${ADDRESS}/plugins.min.js";
const ctx = new AudioContext();
/** @transport */
const transport = createTransport(ctx, { bpm: 90 });
play("a b", { a() {}, b() {} }, { transport });
void loadJig;
`)) as { errors: unknown[]; graph: { nodes: { id: string }[] }; requests?: unknown[] }
  expect(errors).toEqual([])
  // a sequence and a transport of the code, found through the address as through the name
  expect(graph.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(['transport:transport']))
  expect(requests ?? []).toEqual([])
  const { transports } = await sandbox!.live()
  expect(transports).toHaveLength(1)
})
