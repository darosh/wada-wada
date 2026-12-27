// The editor of a Jig in a real frame: sandboxed and opaque, so that it cannot name an origin,
// and still it is told, asks, and is answered with what was applied. The page does what the bridge
// of the spec does (it takes the origin of `init` for the host, and checks `parent`).
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createEditor, type Editor, type EditorHost } from '../../../plugins-gui/src/jig-ui.ts'
import type { JigProfile } from '../../../plugins/src/jig-profile.ts'

const PAGE = `<!doctype html><html><head><title>t</title></head><body><script>
let host = null
addEventListener('message', (event) => {
  if (event.source !== parent) return
  if (host === null) {
    if (event.data?.type !== 'init') return
    host = event.origin
    parent.postMessage({ type: 'parameter', symbol: 'time', value: 99999 }, host)
    parent.postMessage({ type: 'resize', height: 333 }, host)
    parent.postMessage({ type: 'plugin', payload: { said: event.data.profile.port[0].symbol } }, host)
    return
  }
  if (event.origin !== host) return
  if (event.data.type === 'parameter') parent.postMessage({ type: 'plugin', payload: { shown: event.data.value } }, host)
  if (event.data.type === 'plugin') parent.postMessage({ type: 'plugin', payload: { back: event.data.payload } }, host)
})
parent.postMessage({ type: 'ready' }, '*')
</script></body></html>`

const profile = {
  iri: 'https://x.test/p/',
  label: 'P',
  ports: [
    {
      symbol: 'time',
      name: 'Time',
      default: 1,
      min: 1,
      max: 4000,
      properties: [],
      scalePoints: [],
    },
  ],
} as unknown as JigProfile

let editor: Editor | undefined
afterEach(() => editor?.dispose())

test('a page in an opaque frame is told, asks, is answered with what was applied, and relays', async () => {
  const toProcessor = vi.fn()
  let sendFromProcessor: ((payload: unknown) => void) | undefined
  const host: EditorHost = {
    profile,
    values: () => ({ time: 1 }),
    set: (symbol, value) => (symbol === 'time' ? Math.min(4000, value) : undefined),
    toProcessor,
    fromProcessor: (listener) => {
      sendFromProcessor = listener
      return () => {}
    },
  }
  editor = createEditor(PAGE, host)
  document.body.append(editor.element)
  await vi.waitFor(() => expect(toProcessor).toHaveBeenCalledWith({ said: 'time' }))
  // asked for 99999, answered with 4000: that is what the page draws
  await vi.waitFor(() => expect(toProcessor).toHaveBeenCalledWith({ shown: 4000 }))
  expect(editor.element.style.height).toBe('333px')
  // what the processor says is relayed to the page, and what the page says to the processor
  sendFromProcessor!({ level: 1 })
  await vi.waitFor(() => expect(toProcessor).toHaveBeenCalledWith({ back: { level: 1 } }))
})
