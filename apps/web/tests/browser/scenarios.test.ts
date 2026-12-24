// The scenarios of tests/scenarios/*.wada, each run on a silent session. See packages/scenario/README.md.
import { afterEach, expect, test } from 'vite-plus/test'
import { parse, run } from '@wada-wada/scenario'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'
import { scenarioTarget } from './support/scenario-target.ts'

const files = import.meta.glob('../scenarios/*.wada', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** The document that a scenario starts from, before its own `setSource`. */
const START = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

let session: Session | undefined
afterEach(() => session?.stop())

test('there are scenarios', () => {
  expect(Object.keys(files).length).toBeGreaterThan(0)
})

for (const [path, text] of Object.entries(files)) {
  const name = path.split('/').pop()!
  // the code panel, the theme, the camera and the shots are the page's: those scenarios are for the whole app (scenarios-app.test.ts)
  const wholeApp = /^\s*((open|close) editor|theme|camera|screenshot|load example)\b/m.test(text)
  const define = wholeApp ? test.skip : test
  define(
    name,
    async () => {
      const parsed = parse(text)
      if (!parsed.ok)
        throw new Error(parsed.errors.map((e) => `${name}:${e.line} ${e.message}`).join('\n'))
      session = new Session()
      const w = new Workspace(session, START)
      w.silentAgent = true
      const result = await run(parsed.scenario, scenarioTarget(w))
      if (!result.ok) throw new Error(`${name}:${result.line} ${result.message}`)
    },
    60_000,
  )
}
