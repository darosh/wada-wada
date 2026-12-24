// The commands of a scenario that need the whole page (theme, camera, shot, example), played by
// `window.wada.scenario.play`, the way the driver of the banner plays them.
import { parse } from '@wada-wada/scenario'
import { themeNames, themeOf } from '@wada-wada/ui-3d'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { examplesByName } from '../../src/examples.ts'

type Result = { ok: true } | { ok: false; line?: number; message: string }
type Pose = { x: number; y: number; z: number; reach: number; tilt: number; yaw: number }
const demo = import.meta.glob('../scenarios/demo_banner.wada', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const play = (text: string): Promise<Result> =>
  (
    window as unknown as { wada: { scenario: { play(t: string): Promise<Result> } } }
  ).wada.scenario.play(text)
const view = () =>
  (one('[data-view="3d"]') as HTMLElement & { view: { pose(): Pose | undefined } }).view
const codeBackground = () => getComputedStyle(one('.code')).getPropertyValue('--code-bg').trim()
const capture = window as unknown as {
  __wadaCapture?: { shot(name: string): Promise<void> }
}

describe('page commands of a scenario', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await vi.waitFor(() => expect((window as any).wada?.scenario?.play).toBeTruthy(), 10_000)
  }, 40_000)

  test('theme sets the theme, and an unknown one says which there are', async () => {
    const other = themeNames.find((n) => themeOf(n).background !== codeBackground())!
    expect(await play(`theme ${other}`)).toEqual({ ok: true })
    await vi.waitFor(() => expect(codeBackground()).toBe(themeOf(other).background))
    const bad = await play('theme nonsense')
    expect(bad).toMatchObject({ ok: false, line: 1 })
    expect((bad as { message: string }).message).toContain(themeNames[0])
    expect(codeBackground()).toBe(themeOf(other).background)
  }, 30_000)

  test('load example puts the example in the document, an unknown one says which there are', async () => {
    const { examples } = examplesByName()
    const name = Object.keys(examples).find((n) => n.startsWith('play-'))!
    expect(await play(`load example ${name}`)).toEqual({ ok: true })
    const document = (await (window as any).wada.snapshot()).document as string
    // the app puts the places of the nodes after the code
    expect(document.slice(0, 300)).toBe(examples[name]!.slice(0, 300))
    const bad = await play('load example nonsense')
    expect(bad).toMatchObject({ ok: false, line: 1 })
    expect((bad as { message: string }).message).toContain(name)
  }, 30_000)

  test('camera puts the camera at the pose', async () => {
    await vi.waitFor(() => expect(view().pose()).toBeDefined(), 10_000)
    const p = view().pose()!
    const text = `camera ${p.x} ${p.y} 0 ${p.reach * 0.75} 40 25`
    expect(await play(text)).toEqual({ ok: true })
    expect(view().pose()).toMatchObject({ reach: p.reach * 0.75, tilt: 40, yaw: 25 })
  }, 30_000)

  test('a screenshot with nothing to take it is none', async () => {
    expect(capture.__wadaCapture).toBeUndefined()
    expect(await play('screenshot a')).toEqual({ ok: true })
  }, 30_000)

  test('a screenshot is taken with the editor closed and the HUD gone, and the editor comes back', async () => {
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(one('.over').classList.contains('hidden')).toBe(false))
    const seen: { name: string; hidden: boolean; hud: string; notes: string }[] = []
    capture.__wadaCapture = {
      async shot(name) {
        seen.push({
          name,
          hidden: one('.over').classList.contains('hidden'),
          hud: getComputedStyle(one('.hud')).opacity,
          notes: getComputedStyle(one('.notes')).display,
        })
      },
    }
    try {
      expect(await play('screenshot first')).toEqual({ ok: true })
    } finally {
      delete capture.__wadaCapture
    }
    expect(seen).toEqual([{ name: 'first', hidden: true, hud: '0', notes: 'none' }])
    expect(one('.over').classList.contains('hidden')).toBe(false)
    expect(getComputedStyle(one('.notes')).display).not.toBe('none')
    await userEvent.keyboard('{Escape}')
  }, 30_000)

  test('while recording, t, v and x write the theme, the camera and a shot, and not otherwise', async () => {
    const scenario = (
      window as unknown as {
        wada: { scenario: { record(): void; stop(): string; view(): string } }
      }
    ).wada.scenario
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    ;(document.activeElement as HTMLElement | null)?.blur()
    scenario.record()
    await userEvent.keyboard('t')
    await vi.waitFor(() => expect(scenario.view()).toMatch(/^theme \w+$/m))
    await userEvent.keyboard('v')
    await userEvent.keyboard('x')
    const text = scenario.stop()
    log.mockRestore()
    expect(text).toMatch(/^camera (-?[\d.]+ ){5}-?[\d.]+$/m)
    expect(text).toMatch(/^screenshot shot1$/m)
    await userEvent.keyboard('v')
    await userEvent.keyboard('x')
    expect(scenario.view()).toBe(text)
  }, 30_000)

  test('a text that does not parse says the line', async () => {
    expect(await play('run\ncamera 1 2')).toMatchObject({ ok: false, line: 2 })
  }, 30_000)
})

test('the demo of the banner reads, takes 12 shots, and names examples and themes that exist', () => {
  const text = Object.values(demo)[0]
  expect(text).toBeDefined()
  const parsed = parse(text!)
  if (!parsed.ok) throw new Error(parsed.errors.map((e) => `${e.line} ${e.message}`).join('\n'))
  const pages = parsed.scenario.commands.flatMap((c) => (c.kind === 'page' ? [c.action] : []))
  expect(pages.filter((a) => a.do === 'screenshot')).toHaveLength(12)
  const { examples } = examplesByName()
  for (const a of pages) {
    if (a.do === 'loadExample') expect(Object.keys(examples)).toContain(a.name)
    if (a.do === 'theme') expect(themeNames).toContain(a.name)
  }
})
