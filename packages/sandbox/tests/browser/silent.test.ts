// A silent run: the code plays and the meters read it, but nothing goes to the output.
import { afterEach, expect, test } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox, type SandboxOptions } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const CODE = `
const ctx = new AudioContext();
const source = new ConstantSourceNode(ctx, { offset: 0.5 });
source.connect(ctx.destination);
source.start();
`

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function listen(options?: SandboxOptions) {
  const made = await fromClick(() => (sandbox = createSandbox(CODE, options)).run())
  expect(made.errors).toEqual([])
  await sleep(250)
  return (await sandbox!.live()).nodes.destination!
}

test('a silent run is measured as a run that is heard, and is told to be silent', async () => {
  const destination = await listen({ silent: true })
  expect(destination.output!.silent).toBe(true)
  expect(destination.signal!.peak).toBeCloseTo(0.5, 2)
})

test('a run is not silent unless it is asked to be', async () => {
  const destination = await listen()
  expect(destination.output!.silent).toBeFalsy()
  expect(destination.signal!.peak).toBeCloseTo(0.5, 2)
})
