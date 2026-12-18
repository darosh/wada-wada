// A script file let go over the page replaces the code; over the code the editor takes it.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import type * as Monaco from 'monaco-editor'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
/** The text of the editor, the code as it is now. */
const text = (): string =>
  (
    document.querySelector('.editor .host') as
      | (HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor })
      | null
  )?.editor?.getValue() ?? ''

function transfer(name: string, text: string) {
  const data = new DataTransfer()
  data.items.add(new File([text], name))
  return data
}

/** A drag event of one file, at `x` from the left edge of the page. */
function fire(
  type: 'dragover' | 'drop',
  name: string,
  text: string,
  target: EventTarget,
  x: number,
) {
  const event = new DragEvent(type, {
    dataTransfer: transfer(name, text),
    clientX: x,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event
}

const script = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 330 });
osc.connect(ctx.destination);
osc.start();
`

describe('dropping a script', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    history.replaceState(null, '', '#formant')
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      () => expect(one('[data-action="add-node"]').hasAttribute('disabled')).toBe(false),
      20_000,
    )
  })

  test('over the 3D view it says what it does, and replaces the code', async () => {
    // the editor is made when the code is shown first
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(text()).toContain('AudioContext'), 20_000)
    await userEvent.keyboard('{Escape}')
    expect(text()).not.toContain('frequency: 330')
    fire('dragover', 'sound.js', script, window, innerWidth - 40)
    await vi.waitFor(() => expect(one('[data-drop-hint]').textContent).toContain('JS file'))
    const event = fire('drop', 'sound.js', script, window, innerWidth - 40)
    expect(event.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(text()).toBe(script), 10_000)
    expect(document.querySelector('[data-drop-hint]')).toBeNull()
  })

  test('a file of another kind is left to the browser', () => {
    for (const name of ['data.json', 'notes.txt'])
      expect(fire('drop', name, '{}', window, innerWidth - 40).defaultPrevented).toBe(false)
  })

  test('over the code the page keeps out of it, for the editor to take', async () => {
    await userEvent.keyboard('{Escape}')
    const code = await vi.waitFor(() => one('.code'))
    await vi.waitFor(() => expect(text()).toBe(script))
    const reached: string[] = []
    code.addEventListener('drop', () => reached.push('editor'))
    fire('drop', 'other.js', 'const other = 1;\n', code, 100)
    // the file went to the editor, and the page did not replace the code
    expect(reached).toEqual(['editor'])
    await new Promise((r) => setTimeout(r, 300))
    // not replaced by the page: what the editor does with it is its own
    expect(text()).toContain('frequency: 330')
    await userEvent.keyboard('{Escape}')
  })
})
