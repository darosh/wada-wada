// The scenarios of tests/scenarios/*.wada in the whole app, as an agent drives it through
// `window.wada`, with the code over the view or not as each scenario says. The authority on what
// restarts; `scenarios.test.ts` is the same files on a bare workspace, faster.
import { afterEach, beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { parse, run } from '@wada-wada/scenario'
import { appTarget, codeShown } from './support/app-target.ts'

const files = import.meta.glob('../scenarios/*.wada', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (i?: unknown) => Promise<any>> }).wada

describe('scenarios in the whole app', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await vi.waitFor(() => expect(wada()).toBeTruthy(), 10_000)
  }, 40_000)

  // each scenario starts with the code hidden and nothing playing
  afterEach(async () => {
    await wada().act({ steps: [{ action: 'stop' }] })
    if (codeShown()) await appTarget().ui!('close editor')
  })

  for (const [path, text] of Object.entries(files)) {
    const name = path.split('/').pop()!
    // the theme, the camera and the shots are done by the page itself: scenario-page.test.ts and the banner
    const define = /^\s*(theme|camera|screenshot|load example)\b/m.test(text) ? test.skip : test
    define(
      name,
      async () => {
        const parsed = parse(text)
        if (!parsed.ok)
          throw new Error(parsed.errors.map((e) => `${name}:${e.line} ${e.message}`).join('\n'))
        const result = await run(parsed.scenario, appTarget())
        if (!result.ok) throw new Error(`${name}:${result.line} ${result.message}`)
      },
      90_000,
    )
  }
})
