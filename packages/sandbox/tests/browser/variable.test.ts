// A slider variable takes a new value while the code runs.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createSandbox, type Sandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'

const code = `const ctx = new AudioContext()
const out = new GainNode(ctx)
/** @slider 0 100 1 */
const root = 40
setInterval(() => { out.gain.value = root }, 20)
`

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const gain = async (id = 'out') => (await sandbox!.live()).nodes[id]?.params.gain?.value
const shows = (value: number, id?: string) =>
  vi.waitFor(async () => expect(await gain(id)).toBe(value), 5000)

async function start() {
  await fromClick(() => {
    sandbox = createSandbox(code)
    return sandbox.run()
  })
  await shows(40)
}

test('a setter gives the running code another value', async () => {
  await start()
  await sandbox!.setVariable('root', 50)
  await shows(50)
}, 30_000)

test('a changed number of a slider is heard by an update', async () => {
  await start()
  const updated = sandbox!.update(code.replace('root = 40', 'root = 60'))
  expect(await updated!.heard).toBe(true)
  await shows(60)
}, 30_000)

test('a changed number that was read once is not heard', async () => {
  await start()
  const once = code + 'const twice = root * 2\n'
  sandbox!.dispose()
  await fromClick(() => {
    sandbox = createSandbox(once)
    return sandbox.run()
  })
  const updated = sandbox!.update(once.replace('root = 40', 'root = 60'))
  expect(await updated!.heard).toBe(false)
}, 30_000)

test('code added while it plays reads the value, and follows later changes', async () => {
  await start()
  await sandbox!.setVariable('root', 50)
  const added = `${code}const late = new GainNode(ctx)
setInterval(() => { late.gain.value = root }, 20)
`
  const adding = sandbox!.extend(added)
  expect(typeof adding).not.toBe('string')
  await adding
  await shows(50, 'late')
  await sandbox!.setVariable('root', 52)
  await shows(52, 'late')
}, 30_000)
