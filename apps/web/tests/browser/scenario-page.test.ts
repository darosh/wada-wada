// The commands of a scenario that need the whole page (theme, camera, shot, example), played by
// `window.wada.scenario.play`, the way the driver of the banner plays them.
import { parse } from '@wada-wada/scenario'
import { themeNames, themeOf } from '@wada-wada/ui-3d'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { examplesByName } from '../../src/examples.ts'

type Result = { ok: true } | { ok: false; line?: number; message: string }
type Pose = { x: number; y: number; z: number; reach: number; tilt: number; yaw: number }
const demo = import.meta.glob('../../scripts/banner.wada', {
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
const opacity = () => getComputedStyle(one('.hud')).opacity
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
    const name = Object.keys(examples).find((n) => n.startsWith('test/play-'))!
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

  test('a screenshot has the HUD gone and the code as the scenario has it, shown or not', async () => {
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
      expect(await play('screenshot open')).toEqual({ ok: true })
      expect(one('.over').classList.contains('hidden')).toBe(false)
      expect(await play('close editor\nscreenshot closed')).toEqual({ ok: true })
    } finally {
      delete capture.__wadaCapture
    }
    expect(seen).toEqual([
      { name: 'open', hidden: false, hud: '0', notes: 'none' },
      { name: 'closed', hidden: true, hud: '0', notes: 'none' },
    ])
    expect(getComputedStyle(one('.notes')).display).not.toBe('none')
  }, 30_000)

  test('select selects a node, none clears it, and an unknown one says so', async () => {
    const wada = (window as any).wada
    expect(await play('close editor\nload example composite-synth')).toEqual({ ok: true })
    let id = ''
    await vi.waitFor(async () => {
      id = (await wada.snapshot()).nodes[0]?.id
      expect(id).toBeTruthy()
    })
    expect(await play(`select ${id}`)).toEqual({ ok: true })
    expect((await wada.snapshot()).selected).toEqual([id])
    expect(await play('select none')).toEqual({ ok: true })
    expect((await wada.snapshot()).selected).toEqual([])
    const bad = await play('select nonsense')
    expect(bad).toMatchObject({ ok: false, line: 1 })
    expect((bad as { message: string }).message).toContain('nonsense')
  }, 30_000)

  test('a click on a node is recorded as select, and replays', async () => {
    const wada = (window as any).wada
    const scenario = wada.scenario as { record(): void; stop(): string }
    await play('close editor\nload example composite-synth\nselect none')
    let id = ''
    await vi.waitFor(async () => {
      id = (await wada.snapshot()).nodes[0]?.id
      expect(id).toBeTruthy()
    })
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    scenario.record()
    const canvas = one('[data-view="3d"] canvas')
    const rect = canvas.getBoundingClientRect()
    const at = (
      one('[data-view="3d"]') as HTMLElement & {
        view: { locate(id: string): { x: number; y: number } }
      }
    ).view.locate(id)
    for (const type of ['pointerdown', 'pointerup'])
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: rect.left + at.x,
          clientY: rect.top + at.y,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
        }),
      )
    await vi.waitFor(async () => expect((await wada.snapshot()).selected).toEqual([id]))
    const text = scenario.stop()
    log.mockRestore()
    expect(text).toMatch(new RegExp(`^select ${id}$`, 'm'))
  }, 30_000)

  test('show info and hide info show the facts of the selected node', async () => {
    const start = 'close editor\nload example composite-synth\nselect osc\n'
    expect(await play(`${start}show info\nwait 600`)).toEqual({ ok: true })
    await vi.waitFor(() => expect(document.querySelector('[data-info]')).not.toBeNull())
    expect(await play(`${start}hide info\nwait 600`)).toEqual({ ok: true })
    await vi.waitFor(() => expect(document.querySelector('[data-info]')).toBeNull())
  }, 30_000)

  test('while recording, the debug shown or hidden is written', async () => {
    const scenario = (window as any).wada.scenario as { record(): void; stop(): string }
    await play('hide debug')
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    scenario.record()
    await play('show debug')
    await play('hide debug')
    const text = scenario.stop()
    log.mockRestore()
    expect(text.split('\n').filter((l) => /^(show|hide) debug$/.test(l))).toEqual([
      'show debug',
      'hide debug',
    ])
  }, 30_000)

  test('while recording, the info shown or hidden is written', async () => {
    const scenario = (window as any).wada.scenario as { record(): void; stop(): string }
    await play('hide info')
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    scenario.record()
    await play('show info')
    await play('hide info')
    const text = scenario.stop()
    log.mockRestore()
    expect(text.split('\n').filter((l) => /^(show|hide) info$/.test(l))).toEqual([
      'show info',
      'hide info',
    ])
  }, 30_000)

  test('hide hud and show hud keep the HUD as they say, also in a shot, until the run ends', async () => {
    const seen: string[] = []
    capture.__wadaCapture = {
      async shot() {
        seen.push(opacity())
      },
    }
    try {
      expect(await play('hide hud\nscreenshot a\nshow hud\nscreenshot b')).toEqual({ ok: true })
    } finally {
      delete capture.__wadaCapture
    }
    expect(seen).toEqual(['0', '1'])
    // the run is over: the HUD is as it always is, awake until it has been idle
    await vi.waitFor(() => expect(opacity()).toBe('1'))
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

test('the demo of the banner reads, takes shots, and names examples and themes that exist', () => {
  const text = Object.values(demo)[0]
  expect(text).toBeDefined()
  const parsed = parse(text!)
  if (!parsed.ok) throw new Error(parsed.errors.map((e) => `${e.line} ${e.message}`).join('\n'))
  const pages = parsed.scenario.commands.flatMap((c) => (c.kind === 'page' ? [c.action] : []))
  expect(pages.filter((a) => a.do === 'screenshot').length).toBeGreaterThan(0)
  const { examples } = examplesByName()
  for (const a of pages) {
    if (a.do === 'loadExample') expect(Object.keys(examples)).toContain(a.name)
    if (a.do === 'theme') expect(themeNames).toContain(a.name)
  }
})
