import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import {
  FRAME_HEIGHT,
  RELAY_LIMIT,
  createEditor,
  jsonLdOf,
  withPrelude,
  type Editor,
  type EditorHost,
} from '../src/jig-ui.ts'
import { DARK } from '../src/jig-theme.ts'
import { bypass, gain, mode, profile } from './fixtures.ts'

describe('withPrelude', () => {
  test('goes first in the head', () => {
    const out = withPrelude(
      '<!doctype html><html><head><title>t</title></head><body></body></html>',
    )
    expect(out).toMatch(/<head><script>.*<\/script><title>/s)
  })
  test('goes after the doctype of a page with no head, and before a page with neither', () => {
    expect(withPrelude('<!DOCTYPE html><p>x</p>')).toMatch(
      /^<!DOCTYPE html><script>.*<\/script><p>x<\/p>$/s,
    )
    expect(withPrelude('<p>x</p>')).toMatch(/^<script>.*<\/script><p>x<\/p>$/s)
  })
  test('puts the colours after what the page says, at the end of the body or of the page', () => {
    const body = withPrelude('<html><head></head><body><p>x</p></body></html>', DARK)
    expect(body).toMatch(/<p>x<\/p><style>:root\{color-scheme:dark.*<\/style><\/body>/s)
    expect(withPrelude('<p>x</p>', DARK)).toMatch(/<p>x<\/p><style>:root/)
  })
})

test('jsonLdOf says what an editor draws from', () => {
  const p = profile({ comment: 'An echo.', ports: [gain, bypass, mode] })
  const ld = jsonLdOf(p)
  expect(ld['@id']).toBe(p.iri)
  expect(ld.label).toBe('Echo')
  expect(ld.comment).toBe('An echo.')
  expect(ld.port.map((x) => x.symbol)).toEqual(['gain', 'bypass', 'mode'])
  expect(ld.port[0]).toMatchObject({
    '@id': `${p.iri}#gain`,
    minimum: -24,
    maximum: 6,
    default: 0,
    comment: 'How loud.',
  })
  expect(ld.port[2]!.scalePoint).toHaveLength(3)
  expect(jsonLdOf(profile()).comment).toBeNull()
})

// The page of the editor answers for the test: what comes from the host it sends back as a message of
// the plugin, and what the processor asks it to say, it says.
const PAGE = `<!doctype html><html><head></head><body><script>
addEventListener('message', (e) => {
  const d = e.data
  if (d && d.type === 'plugin' && d.payload && d.payload.burst)
    for (let n = 0; n < d.payload.burst; n++) parent.postMessage({ type: 'plugin', payload: { n } }, '*')
  else if (d && d.type === 'plugin' && d.payload && d.payload.say) parent.postMessage(d.payload.say, '*')
  else parent.postMessage({ type: 'plugin', payload: { got: d } }, '*')
})
parent.postMessage({ type: 'ready' }, '*')
</script></body></html>`

function setup(values: Record<string, number> = { gain: 0 }) {
  const sent: any[] = []
  const toEditor = new Set<(payload: unknown) => void>()
  const live = { ...values }
  const host: EditorHost = {
    profile: profile({ ports: [gain] }),
    values: () => ({ ...live }),
    set: (symbol, value) => {
      if (symbol !== 'gain') return undefined
      live.gain = Math.min(6, value)
      return live.gain
    },
    toProcessor: (payload) => sent.push(payload),
    fromProcessor: (listener) => {
      toEditor.add(listener)
      return () => toEditor.delete(listener)
    },
  }
  return {
    host,
    sent,
    live,
    say: (payload: unknown) => {
      for (const listener of toEditor) listener(payload)
    },
    listening: () => toEditor.size,
  }
}
/** Asks the frame to say a message, as if it were its own. */
const say = (s: ReturnType<typeof setup>, message: unknown) => s.say({ say: message })
const gots = (sent: any[]) => sent.map((s) => s.got).filter(Boolean)

describe('createEditor', () => {
  let editor: Editor | undefined
  afterEach(() => editor?.dispose())
  const open = (s: ReturnType<typeof setup>, html = PAGE) => {
    editor = createEditor(html, s.host)
    document.body.append(editor.element)
    return editor
  }

  test('is a frame that has no origin and no say but its scripts', () => {
    const s = setup()
    const { element } = open(s)
    expect(element.getAttribute('sandbox')).toBe('allow-scripts')
    expect(element.title).toBe('Echo editor')
    expect(element.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(element.style.height).toBe(`${FRAME_HEIGHT.min * 2}px`)
    expect(element.srcdoc).toContain('Object.defineProperty(window')
  })

  test('answers ready with the profile and the values of the parameters', async () => {
    const s = setup({ gain: -3 })
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    expect(gots(s.sent)[0]).toMatchObject({
      type: 'init',
      parameters: { gain: -3 },
      capabilities: [],
      profile: { label: 'Echo' },
    })
  })

  test('applies a request, and answers with the value that was applied', async () => {
    const s = setup()
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    say(s, { type: 'parameter', symbol: 'gain', value: 40 })
    await vi.waitFor(() =>
      expect(gots(s.sent).at(-1)).toEqual({ type: 'parameter', symbol: 'gain', value: 6 }),
    )
    expect(s.live.gain).toBe(6)
  })

  test('says nothing to a request that is not one of a parameter', async () => {
    const s = setup()
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    say(s, { type: 'parameter', symbol: 'nothing', value: 1 })
    say(s, { type: 'parameter', symbol: 'gain', value: Number.NaN })
    say(s, { type: 'parameter', symbol: 7, value: 1 })
    say(s, 'a string')
    say(s, { type: 'mystery' })
    // the last one is answered, so what came before it had its turn
    say(s, { type: 'parameter', symbol: 'gain', value: 2 })
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(2))
    expect(s.live.gain).toBe(2)
  })

  test('is as tall as it asks, from the least to the most', async () => {
    const s = setup()
    const { element } = open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    say(s, { type: 'resize', height: 300.2 })
    await vi.waitFor(() => expect(element.style.height).toBe('301px'))
    say(s, { type: 'resize', height: 5 })
    await vi.waitFor(() => expect(element.style.height).toBe(`${FRAME_HEIGHT.min}px`))
    say(s, { type: 'resize', height: 5000 })
    await vi.waitFor(() => expect(element.style.height).toBe(`${FRAME_HEIGHT.max}px`))
    say(s, { type: 'resize', height: 'tall' })
    say(s, { type: 'parameter', symbol: 'gain', value: 1 })
    await vi.waitFor(() => expect(gots(s.sent).at(-1)).toMatchObject({ value: 1 }))
    expect(element.style.height).toBe(`${FRAME_HEIGHT.max}px`)
  })

  test('relays what the frame says to the processor, and what the processor says to the frame', async () => {
    const s = setup()
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    say(s, { type: 'plugin', payload: { hello: 1 } })
    await vi.waitFor(() => expect(s.sent).toContainEqual({ hello: 1 }))
    s.say({ from: 'processor' })
    await vi.waitFor(() =>
      expect(gots(s.sent).at(-1)).toEqual({ type: 'plugin', payload: { from: 'processor' } }),
    )
  })

  test('limits what the frame sends to the processor in a second', async () => {
    const s = setup()
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    s.say({ burst: RELAY_LIMIT + 40 })
    // the frame's echo of `init` was the first of the second
    await vi.waitFor(() => expect(s.sent.filter((x) => 'n' in x)).toHaveLength(RELAY_LIMIT - 1))
    // a request is not a message of the plugin, so the limit does not hold it back
    say(s, { type: 'parameter', symbol: 'gain', value: 3 })
    await vi.waitFor(() => expect(s.live.gain).toBe(3))
    expect(s.sent.filter((x) => 'n' in x)).toHaveLength(RELAY_LIMIT - 1)
  })

  test('tells the frame what changes elsewhere', async () => {
    const s = setup()
    open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    s.live.gain = -9
    await vi.waitFor(() =>
      expect(gots(s.sent).at(-1)).toEqual({ type: 'parameter', symbol: 'gain', value: -9 }),
    )
  })

  test('ignores a message of another window, and the processor before the frame is ready', () => {
    const s = setup()
    open(s, '<!doctype html><p>never ready</p>')
    window.postMessage({ type: 'ready' }, '*')
    s.say({ early: true })
    expect(s.sent).toEqual([])
  })

  test('lets go of everything when it is disposed', async () => {
    const s = setup()
    const { element } = open(s)
    await vi.waitFor(() => expect(gots(s.sent)).toHaveLength(1))
    expect(s.listening()).toBe(1)
    editor!.dispose()
    expect(s.listening()).toBe(0)
    expect(element.isConnected).toBe(false)
  })

  test('gives the frame the colours it is given', () => {
    const s = setup()
    editor = createEditor(PAGE, s.host, { ...DARK, accent: '#fedcba' })
    expect(editor.element.srcdoc).toContain('--accent:#fedcba')
  })
})
