// The 3D view in the whole app, with the examples of `examples/`: what is changed there is written into the code.
import type * as Monaco from 'monaco-editor'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { loadExample } from './menu.ts'

const examples = import.meta.glob('../../../../examples/example-*.js')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const text = (selector: string) => all(selector).map((e) => e.textContent)
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor!
const code = () => editor().getValue()
type Scene = {
  locate(id: string): { x: number; y: number }
  cells(): Record<string, [number, number]>
}
const scene = () => (one('[data-view="3d"]') as HTMLElement & { view: Scene }).view
const cells = () => Object.keys(scene().cells())

/** Loading an example only warms it up. */
async function start(example: string) {
  await loadExample(example)
  // as a user would: once it is there
  await vi.waitFor(() => expect(all('[data-note="loading"]')).toHaveLength(0), 12_000)
  await userEvent.click(one('[data-action="run"]'))
}

/** Sends a pointer event to the 3D view, at a place of it. */
function pointer(type: string, { x, y }: { x: number; y: number }, buttons = 1) {
  const canvas = one('[data-view="3d"] canvas')
  const rect = canvas.getBoundingClientRect()
  canvas.dispatchEvent(
    new PointerEvent(type, {
      clientX: rect.left + x,
      clientY: rect.top + y,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : buttons,
      bubbles: true,
    }),
  )
}

async function clickNode(node: string) {
  const at = scene().locate(node)
  pointer('pointerdown', at)
  pointer('pointerup', at)
  await sleep(300)
}

/** Takes a node of the 3D view and moves the pointer. */
async function dragIn3d(node: string, [dx, dy]: [number, number]) {
  const start = scene().locate(node)
  pointer('pointerdown', start)
  pointer('pointermove', { x: start.x + dx, y: start.y + dy })
  await sleep(100)
  pointer('pointerup', { x: start.x + dx, y: start.y + dy })
  await sleep(600)
}

async function play(example: string, nodes: number) {
  await start(example)
  await sleep(3500)
  expect(text('.errors')).toEqual([])
  expect(cells().length).toBeGreaterThanOrEqual(nodes)
}

describe.skipIf(!Object.keys(examples).length)('3D view', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    // the code is over the view, for the tests to read and to type in
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(editor()).toBeTruthy(), 20_000)
  }, 40_000)

  test('a node dropped in 3D is written into the file, without a new run', async () => {
    await play('dev/drone', 30)
    const sandbox = one('iframe')
    await dragIn3d('analyser', [0, -150])
    expect(code()).toContain('"cells"')
    expect(code()).not.toContain('@wada debug')
    expect(one('iframe')).toBe(sandbox)
    expect(text('.note')).toEqual([])
    await userEvent.click(one('[data-action="stop"]'))
  })

  test('the picture of a filter is dragged in 3D, and the code has the new frequency', async () => {
    await play('dev/drone', 30)
    const sandbox = one('iframe')
    const before = code()
    await dragIn3d('filter', [60, 0])
    expect(code()).not.toBe(before)
    expect(code()).not.toContain('"cells"')
    expect(code()).toMatch(/filter\.frequency\.value = [\d.]+/)
    expect(/filter\.frequency\.value = ([\d.]+)/.exec(code())![1]).not.toBe(
      /filter\.frequency\.value = ([\d.]+)/.exec(before)![1],
    )
    expect(one('iframe')).toBe(sandbox)
    expect(text('.errors')).toEqual([])
    await userEvent.click(one('[data-action="stop"]'))
  })

  test('the level of a gain is dragged in 3D, and the code has the new number', async () => {
    await play('dev/drone', 30)
    const sandbox = one('iframe')
    await dragIn3d('subGain', [0, -40])
    // 0.4 on a scale to 2, up by 40 of its 200 pixels
    await vi.waitFor(() => expect(code()).toMatch(/subGain\.gain\.value = 0\.8\b/), 5000)
    expect(code()).not.toContain('"cells"')
    expect(one('iframe')).toBe(sandbox)
    expect(text('.errors')).toEqual([])
    await userEvent.click(one('[data-action="stop"]'))
  })

  // neither value is in the code: writing the first one adds a line, which runs again
  test('a drag that sets two values of a filter writes both', async () => {
    editor().setValue(`const ctx = new AudioContext()
const osc = ctx.createOscillator()
const peak = ctx.createBiquadFilter()
peak.type = 'peaking'
osc.connect(peak)
peak.connect(ctx.destination)
osc.start()
`)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(() => expect(cells()).toContain('peak'), 10_000)
    await sleep(800)
    await dragIn3d('peak', [60, -40])
    await vi.waitFor(() => expect(code()).toMatch(/peak\.gain\.value = /), 5000)
    expect(code()).toMatch(/peak\.frequency\.value = /)
    expect(text('.errors')).toEqual([])
    await userEvent.click(one('[data-action="stop"]'))
  })

  test('a property of an analyser, dragged by its name in 3D, is written', async () => {
    editor().setValue(`const ctx = new AudioContext()
const osc = ctx.createOscillator()
const scope = ctx.createAnalyser()
osc.connect(scope)
scope.connect(ctx.destination)
osc.start()
`)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(() => expect(cells()).toContain('scope'), 10_000)
    await sleep(800)
    // as a user would: a click on the node
    await clickNode('scope')
    const element = one('[data-view="3d"]') as HTMLElement & {
      view: { annotations(): string[]; locateEntry(param: string): { x: number; y: number } }
    }
    const canvas = element.querySelector('canvas')!
    await sleep(500)
    expect(element.view.annotations()).toContain('fft 2048')
    const { x, y } = element.view.locateEntry('fftSize')
    const pointer = (type: string, dy: number) => {
      const rect = canvas.getBoundingClientRect()
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: rect.left + x,
          clientY: rect.top + y + dy,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
        }),
      )
    }
    // one step up, which is up the screen
    pointer('pointerdown', 0)
    pointer('pointermove', -40)
    await sleep(100)
    pointer('pointerup', -40)
    await vi.waitFor(() => expect(code()).toMatch(/scope\.fftSize = 4096/), 5000)
    expect(text('.errors')).toEqual([])
    await userEvent.click(one('[data-action="stop"]'))
  })
})
