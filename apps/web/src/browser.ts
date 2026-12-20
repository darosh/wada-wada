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
