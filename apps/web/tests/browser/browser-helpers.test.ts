// What the page asks of the browser: saving a file, full screen, a link that is copied.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { copyLink, downloadText, toggleFullscreen } from '../../src/browser.ts'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  history.replaceState(null, '', location.pathname)
})

test('a text is saved as a file by a link that is clicked, and let go of', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({ name: this.download, href: this.href })
  })
  const clicked: { name: string; href: string }[] = []
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  downloadText('tune.js', 'play()')
  expect(click).toHaveBeenCalledOnce()
  expect(clicked[0].name).toBe('tune.js')
  expect(clicked[0].href).toMatch(/^blob:/)
  expect(revoke).toHaveBeenCalledOnce()
})

test('full screen is asked for, and left when it is on', async () => {
  const request = vi
    .spyOn(document.documentElement, 'requestFullscreen')
    .mockRejectedValue(new Error('not now'))
  toggleFullscreen()
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce())

  const exit = vi.spyOn(document, 'exitFullscreen').mockResolvedValue()
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => document.body,
  })
  try {
    toggleFullscreen()
    expect(exit).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledOnce()
  } finally {
    // the property is the document's own now: the prototype has it again without it
    delete (document as { fullscreenElement?: unknown }).fullscreenElement
  }
})

test('a link is in the clipboard when the browser allows it', async () => {
  const written: Promise<Blob>[] = []
  vi.stubGlobal('navigator', {
    clipboard: {
      write: async (items: ClipboardItem[]) => {
        written.push(items[0].getType('text/plain'))
      },
    },
  })
  const { link, copied } = await copyLink(Promise.resolve('abc'))
  expect(copied).toBe(true)
  expect(link).toBe(`${location.origin}${location.pathname}${location.search}#abc`)
  expect(await (await written[0]).text()).toBe(link)
})

test('without the clipboard the link is in the address bar', async () => {
  vi.stubGlobal('navigator', {
    clipboard: {
      write: async () => {
        throw new Error('not secure')
      },
    },
  })
  const { link, copied } = await copyLink(Promise.resolve('xyz'))
  expect(copied).toBe(false)
  expect(location.hash).toBe('#xyz')
  expect(link.endsWith('#xyz')).toBe(true)
})
