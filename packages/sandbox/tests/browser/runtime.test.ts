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
