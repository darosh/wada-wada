import { describe, expect, test } from 'vite-plus/test'
import { allows, cspOf, DEFAULT_POLICY, lineFor, parsePolicy } from '../../src/policy.ts'

// what index.ts built before the policy existed, and the plugins of Jig Essentials that the defaults have since
const OLD_CSP =
  "default-src 'none'; connect-src blob: https://cdn.freesound.org/previews/ https://cdnjs.cloudflare.com/ajax/libs/ https://cdn.jsdelivr.net/npm/ https://strandz.it/jig-essentials/plugins/ https://cdn.jsdelivr.net/sm/; media-src https://cdn.freesound.org/previews/; script-src 'unsafe-inline' blob: https://cdnjs.cloudflare.com/ajax/libs/ https://cdn.jsdelivr.net/npm/ https://strandz.it/jig-essentials/plugins/ 'wasm-unsafe-eval'"

const normal = (csp: string) =>
  csp
    .split('; ')
    .map((d) => d.split(' ').toSorted().join(' '))
    .toSorted()
const lines = (text: string) => parsePolicy(text).lines

describe('parsePolicy', () => {
  test('the defaults are valid and give the CSP that the sandbox had, and more for a GUI', () => {
    const { lines, errors } = parsePolicy(DEFAULT_POLICY)
    expect(errors).toEqual([])
    // what a GUI needs is in other directives: styles, images and fonts
    const old = cspOf(lines)
      .split('; ')
      .filter((d) => !/^(style|img|font)-src/.test(d))
      .join('; ')
    expect(normal(old)).toEqual(normal(OLD_CSP))
  })

  test.each([
    ['http://a.com/x/'],
    ['https://*.a.com/'],
    ['https:'],
    ['https://a.com'],
    ['https://u:p@a.com/x/'],
    ['media http://a.com/x/'],
  ])('rejects %s, naming its line', (bad) => {
    const { errors, lines } = parsePolicy(`# comment\n\nhttps://ok.com/x/\n${bad}\n`)
    expect(errors).toHaveLength(1)
    expect(errors[0]!.line).toBe(4)
    expect(lines.map((l) => l.url)).toEqual(['https://ok.com/x/'])
  })

  test('blank lines and comments are ignored', () => {
    expect(lines('\n# a\n  \nhttps://a.com/x/\n')).toEqual([
      { url: 'https://a.com/x/', media: false },
    ])
  })
})

describe('allows', () => {
  const policy = lines(DEFAULT_POLICY)
  test('npm of jsdelivr, not its gh', () => {
    expect(allows(policy, 'https://cdn.jsdelivr.net/npm/tone@1/a.js', 'script')).toBe(true)
    expect(allows(policy, 'https://cdn.jsdelivr.net/gh/x/y.js', 'script')).toBe(false)
  })
  test('a line without a trailing slash is that URL only', () => {
    const exact = lines('https://a.com/x.js')
    expect(allows(exact, 'https://a.com/x.js', 'script')).toBe(true)
    expect(allows(exact, 'https://a.com/x.jsx', 'script')).toBe(false)
  })
  test('a media line allows media and not scripts', () => {
    const media = lines('media https://a.com/s/')
    expect(allows(media, 'https://a.com/s/k.wav', 'media')).toBe(true)
    expect(allows(media, 'https://a.com/s/k.wav', 'connect')).toBe(true)
    expect(allows(media, 'https://a.com/s/k.wav', 'script')).toBe(false)
  })
})

describe('cspOf', () => {
  test('once lines are in it', () => {
    expect(cspOf(lines(DEFAULT_POLICY), lines('https://unpkg.com/'))).toContain(
      "script-src 'unsafe-inline' blob: https://cdnjs.cloudflare.com/ajax/libs/ https://cdn.jsdelivr.net/npm/ https://strandz.it/jig-essentials/plugins/ https://unpkg.com/",
    )
  })
})

test('lineFor is the origin and the directory', () => {
  expect(lineFor('https://a.com/p/q/file.js')).toBe('https://a.com/p/q/')
  expect(lineFor('https://a.com/file.js')).toBe('https://a.com/')
})
