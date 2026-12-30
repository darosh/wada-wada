// `import text from './name?raw'`: the text of a section of the document.
import { afterEach, expect, test } from 'vite-plus/test'
import { createSandbox } from '../../src/index.ts'
import { fromClick } from './click.ts'

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

const run = async (code: string) => {
  sandbox = createSandbox(code)
  await fromClick(() => sandbox!.run())
  return sandbox.snapshot()
}

test('an import of a section with ?raw gives its text, with quotes and backslashes as they are', async () => {
  const { errors } = await run(`import text from './data.ts?raw'
if (text !== 'let a: f32 = "x" + \`y\` // \\\\ done') throw new Error('got ' + text)
/// data.ts
let a: f32 = "x" + \`y\` // \\ done
`)
  expect(errors).toEqual([])
})

test('a dynamic import does too, and a section is one text for all that ask', async () => {
  const { errors } = await run(`const { default: a } = await import('./data.ts?raw')
import b from 'data.ts?raw'
if (a !== 'one' || b !== 'one') throw new Error('got ' + a + ' ' + b)
/// data.ts
one
`)
  expect(errors).toEqual([])
})

test('a name that is no section of the document is left to fail as an import does', async () => {
  const { errors } = await run(`import text from './nothing.ts?raw'
console.log(text)
`)
  expect(errors.length).toBeGreaterThan(0)
})
