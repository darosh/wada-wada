// The security policy: which hosts a script may load code and data from. It is a text of one
// entry per line, kept by the app, and the sandbox builds the CSP of its iframe from it.

/** What a request is for: `import` and workers are scripts, samples are media. */
export type Role = 'script' | 'connect' | 'media'

export interface PolicyLine {
  /** `https://host/path/` is a prefix, anything else is that URL only. */
  url: string
  /** A source of samples, not of code. */
  media: boolean
}

export const DEFAULT_POLICY = `# Where a script may load code and data from: one https URL per line.
# A line that ends in / allows everything under it, any other line that URL only.
# "media" in front makes it a source of samples, which are not run.
https://cdnjs.cloudflare.com/ajax/libs/
https://cdn.jsdelivr.net/npm/
https://strandz.it/jig-essentials/plugins/
media https://cdn.freesound.org/previews/
`

/** Open dev tools ask for the source map that a library names, so these may be fetched too. */
const SOURCE_MAPS = 'https://cdn.jsdelivr.net/sm/'

function problem(text: string): string | undefined {
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return 'not a URL'
  }
  if (url.protocol !== 'https:') return 'only https is allowed'
  if (text.includes('*')) return 'wildcards are not allowed'
  if (url.username || url.password) return 'no user or password in a URL'
  if (!/^https:\/\/[^/]+\//.test(text)) return 'a host needs a path, at least a /'
  return undefined
}

export function parsePolicy(text: string): {
  lines: PolicyLine[]
  errors: { line: number; message: string }[]
} {
  const lines: PolicyLine[] = []
  const errors: { line: number; message: string }[] = []
  for (const [i, raw] of text.split('\n').entries()) {
    const entry = raw.trim()
    if (!entry || entry.startsWith('#')) continue
    const media = /^media\s+/.test(entry)
    const url = entry.replace(/^media\s+/, '')
    const message = problem(url)
    if (message) errors.push({ line: i + 1, message })
    else lines.push({ url, media })
  }
  return { lines, errors }
}

export function allows(lines: PolicyLine[], url: string, role: Role): boolean {
  return lines.some(
    (line) =>
      // a source of samples may be fetched too, as the CSP has it
      (role === 'script' ? !line.media : role === 'media' ? line.media : true) &&
      (line.url.endsWith('/') ? url.startsWith(line.url) : url === line.url),
  )
}

const list = (urls: string[]) => [...new Set(urls)].join(' ')

/** The CSP of the iframe: the policy, and what is allowed for one run. */
export function cspOf(lines: PolicyLine[], once: PolicyLine[] = []): string {
  const all = [...lines, ...once]
  const code = all.filter((l) => !l.media).map((l) => l.url)
  const media = all.filter((l) => l.media).map((l) => l.url)
  const connect = [...all.map((l) => l.url), SOURCE_MAPS]
  return [
    `default-src 'none'`,
    `connect-src blob: ${list(connect)}`,
    `media-src ${list(media)}`.trimEnd(),
    `script-src 'unsafe-inline' blob: ${list(code)} 'wasm-unsafe-eval'`,
    // the GUI of a module is made of elements with styles, and of images and fonts of its own host:
    // one that may run code here, and may be fetched from already (connect-src)
    `style-src 'unsafe-inline'`,
    `img-src blob: data: ${list(code)}`,
    `font-src ${list(code)}`.trimEnd(),
  ].join('; ')
}

/** The line that allows a URL, as narrow as a line can be and still be of use: its directory. */
export function lineFor(url: string): string {
  const { origin, pathname } = new URL(url)
  return `${origin}${pathname.slice(0, pathname.lastIndexOf('/') + 1)}`
}
