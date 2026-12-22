// Sliders in the whole app: a drag writes the number of the code, and what plays has it.
import type * as Monaco from 'monaco-editor'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (input?: unknown) => Promise<any>> }).wada
const restarts = async () => (await wada().snapshot()).run.restarts as number
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor
const view = () =>
  (
    one('[data-view="3d"]') as HTMLElement & {
      view: { locate(id: string): { x: number; y: number } | undefined }
    }
  ).view

/** A press on a node of the view, moved to the right, and let go. */
async function dragRight(id: string, pixels: number) {
  const canvas = one('[data-view="3d"] canvas')
  const from = view().locate(id)!
  const box = canvas.getBoundingClientRect()
  const pointer = (type: string, x: number, buttons: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: box.left + x,
        clientY: box.top + from.y,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons,
        bubbles: true,
      }),
    )
  pointer('pointerdown', from.x, 1)
  pointer('pointermove', from.x + pixels / 2, 1)
  await sleep(50)
  pointer('pointermove', from.x + pixels, 1)
  await sleep(50)
  pointer('pointerup', from.x + pixels, 0)
}

/** Puts the code over the view, or takes it away. */
async function showCode(shown: boolean) {
  if (one('.over').classList.contains('hidden') === shown) await userEvent.keyboard('{Escape}')
  if (shown) await vi.waitFor(() => expect(editor()).toBeTruthy(), 20_000)
}

/** Loads a document, runs it, and closes the editor. */
async function play(code: string, ids: string[]) {
  // what an earlier test that failed left playing
  const playing = document.querySelector<HTMLElement>('[data-action="stop"]')
  if (playing) await userEvent.click(playing)
  await showCode(true)
  editor()!.setValue(code)
  await sleep(500)
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(
    async () => expect((await wada().snapshot()).run).toMatchObject({ playing: true, ready: true }),
    20_000,
  )
  await showCode(false)
  await vi.waitFor(() => {
    for (const id of ids) expect(view().locate(id)).toBeTruthy()
  }, 10_000)
  // the camera settles on the new nodes: a drag aims at where they are
  await settled(() => ids.map((id) => view().locate(id)))
}
const code = async () => {
  await showCode(true)
  const text = editor()!.getValue()
  await showCode(false)
  return text
}

const paramOf = async (id: string, name: string) =>
  (await wada().snapshot()).nodes.find((n: { id: string }) => n.id === id)?.params[name]
const written = async () => Number(/const level = ([\d.]+)/.exec(await code())![1])
const stop = () => userEvent.click(one('[data-action="stop"]'))

describe('sliders', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  })

  test('a drag of a parameter slider writes the parameter, without a new run', async () => {
    await play(
      `const ctx = new AudioContext()
const width = new ConstantSourceNode(ctx, { offset: 0.5 })
width.connect(ctx.destination)
width.start()

/* @wada
{
  "version": 2,
  "sliders": {
    "slider": {"to":"width","param":"offset","min":0,"max":1}
  }
}
*/
`,
      ['width', 'slider:slider'],
    )
    const before = await restarts()
    await dragRight('slider:slider', 50)
    await sleep(800)
    expect(await restarts()).toBe(before)
    const offset = Number(/offset: ([\d.]+)/.exec(await code())![1])
    expect(offset).toBeCloseTo(0.75, 1)
    await userEvent.click(one('[data-action="stop"]'))
  }, 60_000)

  test('a slider is added from the menu, takes two cells, and is removed', async () => {
    await play(
      `const ctx = new AudioContext()
const width = new ConstantSourceNode(ctx)
width.start()
`,
      ['width'],
    )
    await userEvent.click(one('[data-action="add-node"]'))
    await userEvent.click(one('[data-menu-item="Instruments"]'))
    await userEvent.click(one('[data-menu-item="Slider"]'))
    await vi.waitFor(() => expect(view().locate('slider:slider')).toBeTruthy(), 20_000)
    await vi.waitFor(() => one('[data-action="remove-selected"]'), 5000)
    await userEvent.click(one('[data-action="remove-selected"]'))
    await vi.waitFor(() => expect(view().locate('slider:slider')).toBeFalsy(), 20_000)
    await userEvent.click(one('[data-action="stop"]'))
  }, 60_000)

  test('a variable slider is heard by an interval, without a new run', async () => {
    await play(
      `const ctx = new AudioContext()
const out = new GainNode(ctx)
/** @slider 0 1 */
const level = 0.25
setInterval(() => { out.gain.value = level }, 20)
`,
      ['out', 'slider:level'],
    )
    const before = await restarts()
    await dragRight('slider:level', 50)
    await sleep(800)
    expect(await restarts()).toBe(before)
    const level = await written()
    expect(level).toBeCloseTo(0.5, 1)
    expect(await paramOf('out', 'gain')).toBeCloseTo(level, 5)
    await stop()
  }, 60_000)

  test('params set to the variable follow a drag and a typed number, without a new run', async () => {
    await play(
      `const ctx = new AudioContext()
/** @slider 0 1 */
const level = 0.25
const left = new GainNode(ctx, { gain: level })
const right = new GainNode(ctx, { gain: level })
left.connect(ctx.destination)
right.connect(ctx.destination)
`,
      ['left', 'right', 'slider:level'],
    )
    const before = await restarts()
    await dragRight('slider:level', 50)
    await sleep(800)
    const level = await written()
    expect(level).toBeCloseTo(0.5, 1)
    for (const id of ['left', 'right']) expect(await paramOf(id, 'gain')).toBeCloseTo(level, 5)
    await showCode(true)
    editor()!.setValue(
      editor()!
        .getValue()
        .replace(/const level = [\d.]+/, 'const level = 0.8'),
    )
    // typed text is put in place when asked
    editor()!.focus()
    const mod = navigator.platform.startsWith('Mac') ? 'Meta' : 'Control'
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`)
    await showCode(false)
    await sleep(1000)
    for (const id of ['left', 'right']) expect(await paramOf(id, 'gain')).toBeCloseTo(0.8, 5)
    expect(await restarts()).toBe(before)
    await stop()
  }, 60_000)

  test.each([
    ['a calculation', 'scaled', 'new GainNode(ctx, { gain: level * 0.5 })'],
    [
      'an option that is no param',
      'scope',
      'new AnalyserNode(ctx, { smoothingTimeConstant: level })',
    ],
    ['a constructor option alone', 'echo', 'new DelayNode(ctx, { maxDelayTime: level })'],
  ])(
    'a variable used by %s runs again, once, when the drag ends',
    async (_, name, made) => {
      await play(
        `const ctx = new AudioContext()
/** @slider 0.1 1 */
const level = 0.25
const ${name} = ${made}
${name}.connect(ctx.destination)
`,
        [name, 'slider:level'],
      )
      const before = await restarts()
      await dragRight('slider:level', 50)
      await vi.waitFor(async () => expect(await restarts()).toBe(before + 1), 10_000)
      await sleep(1500)
      expect(await restarts()).toBe(before + 1)
      await stop()
    },
    60_000,
  )
})
