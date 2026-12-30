// Copy and paste of nodes of the 3D view, as text: it works between windows.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const view = () =>
  (
    one('[data-view="3d"]') as HTMLElement & {
      view: {
        cells(): Record<string, [number, number]>
        locate(id: string): { x: number; y: number }
      }
    }
  ).view

/** What the browser does for Ctrl+C and Ctrl+V: an event on the page with the data in it. */
function clipboard(type: 'copy' | 'paste', text?: string) {
  const data = new DataTransfer()
  if (text !== undefined) data.setData('text/plain', text)
  const event = new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return { text: data.getData('text/plain'), prevented: event.defaultPrevented }
}

describe('the clipboard', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    // or it takes the script that another test file typed: they share the storage of the browser
    history.replaceState(null, '', '#formant')
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      () => expect(one('[data-action="add-node"]').hasAttribute('disabled')).toBe(false),
      20_000,
    )
    // the menu is there while the run settles, but a paste is only taken when it has
    await vi.waitFor(
      () => expect(one('[data-action="refresh"]').getAttribute('data-sync')).toBe('idle'),
      20_000,
    )
  })

  test('code from elsewhere is pasted as nodes, in free cells, and a copy gives it back', async () => {
    const before = Object.keys(view().cells())
    const snippet = `const ctx = new AudioContext();
const clipOsc = new OscillatorNode(ctx, { frequency: 330 });
const clipGain = new GainNode(ctx, { gain: 0.2 });
clipOsc.connect(clipGain);
clipOsc.start();
`
    expect(clipboard('paste', snippet).prevented).toBe(true)
    await vi.waitFor(
      () =>
        expect(Object.keys(view().cells())).toEqual(
          expect.arrayContaining(['clipOsc', 'clipGain']),
        ),
      20_000,
    )
    const cells = Object.values(view().cells()).map(([q, r]) => `${q},${r}`)
    expect(new Set(cells).size).toBe(cells.length)
    expect(Object.keys(view().cells())).toHaveLength(before.length + 2)

    // what was pasted is selected: a copy has it, and the cable between the two
    await vi.waitFor(() => expect(clipboard('copy').text).toContain('clipOsc'), 10_000)
    const copied = clipboard('copy').text
    expect(copied).toContain('const clipGain = new GainNode(')
    expect(copied).toContain('clipOsc.connect(clipGain);')
    expect(copied).toContain('"clipOsc"')

    // pasting it again takes new names
    clipboard('paste', copied)
    await vi.waitFor(
      () =>
        expect(Object.keys(view().cells())).toEqual(
          expect.arrayContaining(['clipOsc2', 'clipGain2']),
        ),
      20_000,
    )
  }, 90_000)

  test('text that is no code is left alone with a note', async () => {
    const before = Object.keys(view().cells()).length
    clipboard('paste', 'just some words')
    await vi.waitFor(() => expect(one('[data-note="refused"]').textContent).toContain('not code'))
    expect(Object.keys(view().cells())).toHaveLength(before)
  })
})
