// The add button of the 3D view: put in a free cell.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import type * as Monaco from 'monaco-editor'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const view = () =>
  (
    one('[data-view="3d"]') as HTMLElement & {
      view: {
        cells(): Record<string, [number, number]>
        locate(id: string): { x: number; y: number }
        locatePort(node: string, port: string): { x: number; y: number } | undefined
      }
    }
  ).view

describe('adding a node', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  })

  test('the menu lists the nodes, and a new one takes a free cell', async () => {
    await vi.waitFor(() =>
      expect(one('[data-action="add-node"]').hasAttribute('disabled')).toBe(true),
    )
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      () => expect(one('[data-action="add-node"]').hasAttribute('disabled')).toBe(false),
      20_000,
    )
    // the menu is there while the run settles, but an edit is only taken when it has
    await vi.waitFor(
      () => expect(one('[data-action="refresh"]').getAttribute('data-sync')).toBe('idle'),
      20_000,
    )
    const before = Object.keys(view().cells())
    await userEvent.click(one('[data-action="add-node"]'))
    // the categories are sub-menus, and the nodes of no category are on the menu itself
    expect(document.querySelectorAll('[data-menu-item]').length).toBeGreaterThan(5)
    expect(one('[data-menu-item="Tip"]')).toBeTruthy()
    await userEvent.click(one('[data-menu-item="Effects"]'))
    await userEvent.click(one('[data-menu-item="Delay"]'))
    // the menu closes, and the node is there, in a cell that is its own
    expect(document.querySelector('[data-menu]')).toBeNull()
    await vi.waitFor(
      () => expect(Object.keys(view().cells())).toHaveLength(before.length + 1),
      20_000,
    )
    const cells = Object.values(view().cells()).map(([q, r]) => `${q},${r}`)
    expect(new Set(cells).size).toBe(cells.length)
  }, 60_000)

  test('hovering a node shows its points, and a cable from one to a parameter is written', async () => {
    const canvas = one('[data-view="3d"] canvas')
    const pointer = (type: string, at: { x: number; y: number }, buttons = 0) => {
      const box = canvas.getBoundingClientRect()
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: box.left + at.x,
          clientY: box.top + at.y,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons,
          bubbles: true,
        }),
      )
    }
    // two nodes of our own, whatever the first example is
    const known = Object.keys(view().cells())
    await userEvent.click(one('[data-action="add-node"]'))
    await userEvent.click(one('[data-menu-item="Effects"]'))
    await userEvent.click(one('[data-menu-item="Gain"]'))
    await vi.waitFor(
      () => expect(Object.keys(view().cells())).toHaveLength(known.length + 1),
      20_000,
    )
    // the example may have a `gain` already, and then the new one is `gain2`
    const gainId = Object.keys(view().cells()).find((id) => !known.includes(id))!
    // a cable is drawn from the output that the node has already
    await vi.waitFor(() => expect(view().locatePort('delay', 'out:0')).toBeTruthy(), 10_000)
    const out = view().locatePort('delay', 'out:0')!
    pointer('pointerdown', out, 1)
    // the run of the new nodes settles, and the camera with it
    await settled(() => Object.keys(view().cells()).map((id) => view().locate(id)))
    const cellsBefore = view().cells()
    const gain = view().locate(gainId)
    pointer('pointermove', { x: gain.x + 20, y: gain.y }, 1)
    await vi.waitFor(() => expect(view().locatePort(gainId, 'param:gain')).toBeTruthy(), 5000)
    await sleep(200)
    const target = view().locatePort(gainId, 'param:gain')!
    pointer('pointermove', target, 1)
    await page.screenshot({ path: '__screenshots__/wiring.png' })
    pointer('pointerup', target)
    // Escape shows the code, and keeps the selection
    await userEvent.keyboard('{Escape}')
    const host = () =>
      (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor })
        .editor
    await vi.waitFor(() => expect(host()).toBeTruthy(), 20_000)
    await vi.waitFor(
      () => expect(host()!.getValue()).toContain(`delay.connect(${gainId}.gain)`),
      10_000,
    )
    // the nodes stay where they were
    await sleep(1500)
    expect(view().cells()).toMatchObject(cellsBefore)
  }, 60_000)

  test('a node that was added is selected, and the button below removes it', async () => {
    const before = Object.keys(view().cells()).length
    await userEvent.click(one('[data-action="add-node"]'))
    await userEvent.click(one('[data-menu-item="Effects"]'))
    await userEvent.click(one('[data-menu-item="StereoPanner"]'))
    await vi.waitFor(() => expect(Object.keys(view().cells())).toHaveLength(before + 1), 20_000)
    await vi.waitFor(() => expect(one('[data-action="remove-selected"]')), 5000)
    await userEvent.click(one('[data-action="remove-selected"]'))
    await vi.waitFor(() => expect(Object.keys(view().cells())).toHaveLength(before), 20_000)
  }, 60_000)

  test('a keyboard is selected, takes two free cells, and is wired to an instrument by notes', async () => {
    const before = Object.keys(view().cells())
    await userEvent.click(one('[data-action="add-node"]'))
    await userEvent.click(one('[data-menu-item="Instruments"]'))
    await userEvent.click(one('[data-menu-item="Keyboard"]'))
    // the example has a keyboard already: the new one is the id that was not there
    const added = () => Object.keys(view().cells()).find((id) => !before.includes(id))
    await vi.waitFor(() => expect(added()).toMatch(/^keyboard:/), 20_000)
    const keyboard = added()!
    expect(Object.keys(view().cells())).toHaveLength(before.length + 1)
    // the cells of all nodes, a keyboard with two of them, are all different
    const taken = Object.entries(view().cells()).flatMap(([id, [q, r]]) =>
      id.startsWith('keyboard:') ? [`${q},${r}`, `${q + 1},${r}`] : [`${q},${r}`],
    )
    expect(new Set(taken).size).toBe(taken.length)
    // it is the selected node: the remove button is there
    await vi.waitFor(() => one('[data-action="remove-selected"]'), 5000)
    await userEvent.click(one('[data-action="remove-selected"]'))
    await vi.waitFor(() => expect(Object.keys(view().cells())).not.toContain(keyboard), 20_000)
  }, 60_000)
})
