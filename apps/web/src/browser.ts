// Things the page asks of the browser.

/** The text as a file that the browser saves. */
export function downloadText(filename: string, text: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => {})
}

/**
 * Copies a link that opens the app with what is given in its hash. Gives the link, and whether it
 * is in the clipboard: without one, as over http, the address bar has it, to be copied from there.
 */
export async function copyLink(hash: Promise<string>) {
  const url = hash.then((h) => `${location.origin}${location.pathname}${location.search}#${h}`)
  try {
    // the clipboard is asked at once, with a promise: Safari allows it only in the click itself
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': url.then((u) => new Blob([u], { type: 'text/plain' })),
      }),
    ])
    return { link: await url, copied: true }
  } catch {
    const link = await url
    history.replaceState(null, '', link)
    return { link, copied: false }
  }
}
