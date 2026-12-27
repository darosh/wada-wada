// The stylesheet of an HTML skin (html-skins.md of the spec, "Style"). The author's text is never
// handed to the browser: it is parsed here, every rule and declaration is checked against a list,
// and a new sheet is written from what was recognised. A skin with a problem is refused whole.
//
// A value may hold letters, digits, spaces and a few symbols, and a selector the same with the
// combinators: no quote, no backslash and no `!`, so there is no string to hide `url(` in, no
// escape to spell it with, and no `!important` to put a declaration over those of the host.
//
// Ported from Jiggy (https://github.com/danja/jiggy, Apache-2.0), src/ui/HtmlSkinCss.js.

export const CSS_LIMITS = { bytes: 64 * 1024, rules: 500 }

const PROPERTY = new RegExp(
  '^(' +
    [
      'display',
      'position',
      'top',
      'right',
      'bottom',
      'left',
      'inset(-.*)?',
      'z-index',
      'flex(-.*)?',
      'grid(-.*)?',
      '(row-|column-)?gap',
      'align-.*',
      'justify-.*',
      'place-.*',
      'order',
      'width',
      'height',
      'min-.*',
      'max-.*',
      'margin(-.*)?',
      'padding(-.*)?',
      'box-sizing',
      'overflow(-.*)?',
      'color',
      'background-color',
      'border(-.*)?',
      'outline(-.*)?',
      'box-shadow',
      'accent-color',
      'color-scheme',
      'container-type',
      'font-family',
      'font-size',
      'font-weight',
      'font-style',
      'line-height',
      'letter-spacing',
      'text-align',
      'text-transform',
      'white-space',
    ].join('|') +
    ')$',
)

/** The elements that a skin may contain, which a selector may therefore name. */
export const ELEMENTS = new Set([
  'section',
  'div',
  'span',
  'header',
  'footer',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'fieldset',
  'legend',
  'label',
  'output',
  'input',
  'select',
  'button',
])
const DISPLAY = new Set(['block', 'inline', 'inline-block', 'flex', 'grid', 'contents'])
const POSITION = new Set(['static', 'relative', 'absolute'])
const FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'system-ui',
  'ui-monospace',
  'ui-sans-serif',
  'ui-serif',
])
const FUNCTION_REFUSED = /\b(url|image-set|attr|env|var|expression)\s*\(/i
const VALUE_CHARS = /^[A-Za-z0-9\s.,%#()+\-*/_]*$/
const SELECTOR_CHARS = /^[A-Za-z0-9\s.#>:\-_[\]]+$/
const MEDIA =
  /^\(\s*(min|max)-(width|height)\s*:\s*[^()]+\)(\s+and\s+\(\s*(min|max)-(width|height)\s*:\s*[^()]+\))*$/
const COMPOUND =
  /^(?:[a-z][a-z0-9]*)?(?:\.[A-Za-z_-][\w-]*|#[A-Za-z_-][\w-]*|\[data-param(?:-name|-text|-help)?\]|:(?:hover|focus-visible|checked|first-child))*$/

type Block = { prelude: string; body: string | null }

/** Top-level blocks of `text`, with their braces matched. A statement with no block has no body. */
function blocks(text: string): Block[] | { error: string } {
  const out: Block[] = []
  let depth = 0
  let start = 0
  let open = -1
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') {
      if (depth === 0) open = i
      depth++
    } else if (c === '}') {
      depth--
      if (depth < 0) return { error: 'an unmatched closing brace' }
      if (depth === 0) {
        out.push({ prelude: text.slice(start, open).trim(), body: text.slice(open + 1, i) })
        start = i + 1
      }
    } else if (c === ';' && depth === 0) {
      out.push({ prelude: text.slice(start, i).trim(), body: null })
      start = i + 1
    }
  }
  if (depth !== 0) return { error: 'an unclosed brace' }
  if (text.slice(start).trim()) out.push({ prelude: text.slice(start).trim(), body: null })
  return out
}

function declarationProblem(property: string, value: string): string | undefined {
  if (property.startsWith('--')) return `custom property ${property} is refused`
  if (!PROPERTY.test(property) || property.startsWith('border-image'))
    return `property ${property} is not allowed`
  if (!VALUE_CHARS.test(value))
    return `${property} has a character a value may not hold (a quote, a backslash or !important, for one)`
  if (FUNCTION_REFUSED.test(value)) return `${property} uses a refused function`
  if (property === 'display' && !DISPLAY.has(value)) return `display ${value} is not allowed`
  if (property === 'position' && !POSITION.has(value)) return `position ${value} is not allowed`
  if (property === 'z-index' && !(/^\d+$/.test(value) && Number(value) <= 10))
    return `z-index ${value} is not a whole number from 0 to 10`
  if (property === 'container-type' && value !== 'inline-size')
    return `container-type ${value} is not allowed`
  return fontOrShadowProblem(property, value)
}

/** The two properties that have more to say than their name: a family that is generic, a blur that is small. */
function fontOrShadowProblem(property: string, value: string): string | undefined {
  if (property === 'font-family') {
    const bad = value
      .split(',')
      .map((f) => f.trim().toLowerCase())
      .filter((f) => !FAMILIES.has(f))
    if (bad.length) return `font-family ${bad[0]} is not a generic family`
  }
  if (property === 'box-shadow') {
    const blur = Number(/-?\d+(\.\d+)?px\s+-?\d+(\.\d+)?px\s+(\d+(\.\d+)?)px/.exec(value)?.[3] ?? 0)
    if (blur > 16) return `box-shadow blur ${blur}px is over 16px`
  }
  return undefined
}

function declarations(selector: string, body: string, problems: string[]): string[] {
  const kept: string[] = []
  for (const raw of body.split(';')) {
    if (!raw.trim()) continue
    const at = raw.indexOf(':')
    if (at < 0) {
      problems.push(`${selector}: a declaration with no colon`)
      continue
    }
    const property = raw.slice(0, at).trim().toLowerCase()
    const value = raw.slice(at + 1).trim()
    const problem = declarationProblem(property, value)
    if (problem) problems.push(`${selector}: ${problem}`)
    else kept.push(`${property}:${value}`)
  }
  return kept
}

/** The selector, checked and with its ids rewritten to `prefix`, or nothing with the problem recorded. */
function selectorOf(selector: string, prefix: string, problems: string[]): string | undefined {
  const refused = selector
    .match(/(?<!:):([a-z-]+)/g)
    ?.map((p) => p.slice(1))
    .find((name) => !/^(hover|focus-visible|checked|first-child)$/.test(name))
  if (refused) {
    problems.push(`${selector}: :${refused} is not allowed`)
    return undefined
  }
  if (!SELECTOR_CHARS.test(selector)) {
    problems.push(`${selector}: a character a selector may not hold`)
    return undefined
  }
  if (selector.includes('::')) {
    problems.push(`${selector}: a pseudo-element is refused`)
    return undefined
  }
  const parts = selector
    .trim()
    .split(/\s*>\s*|\s+/)
    .filter(Boolean)
  if (parts.length > 4) {
    problems.push(`${selector}: more than four compound parts`)
    return undefined
  }
  for (const part of parts) {
    const type = /^[a-z][a-z0-9]*/.exec(part)?.[0]
    if (COMPOUND.test(part) && (!type || ELEMENTS.has(type))) continue
    problems.push(`${selector}: ${part} is not an allowed selector`)
    return undefined
  }
  return selector.trim().replace(/#([A-Za-z_-][\w-]*)/g, (_, id) => `#${prefix}${id}`)
}

function atRule(
  prelude: string,
  body: string | null,
  prefix: string,
  problems: string[],
  insideLayer: boolean,
  counter: { rules: number },
): string {
  const [name, ...rest] = prelude.slice(1).split(/\s+/)
  const argument = rest.join(' ')
  if (body === null) {
    problems.push(`@${name} is refused`)
    return ''
  }
  if (name === 'layer') {
    if (insideLayer || argument !== 'skin') {
      problems.push(`@layer ${argument} is not the one skin layer`)
      return ''
    }
    return rules(body, prefix, problems, true, counter)
  }
  if (name === 'media' || name === 'container') {
    if (!insideLayer) {
      problems.push(`@${name} sits outside @layer skin`)
      return ''
    }
    if (!MEDIA.test(argument)) {
      problems.push(`@${name} ${argument}: only width and height conditions are allowed`)
      return ''
    }
    return `@${name} ${argument}{${rules(body, prefix, problems, true, counter)}}`
  }
  problems.push(`@${name} is refused`)
  return ''
}

function rules(
  text: string,
  prefix: string,
  problems: string[],
  insideLayer: boolean,
  counter: { rules: number },
): string {
  const parsed = blocks(text)
  if ('error' in parsed) {
    problems.push(parsed.error)
    return ''
  }
  let out = ''
  for (const { prelude, body } of parsed) {
    if (prelude.startsWith('@')) {
      out += atRule(prelude, body, prefix, problems, insideLayer, counter)
      continue
    }
    counter.rules++
    if (!insideLayer) {
      problems.push(`${prelude}: a rule outside @layer skin`)
      continue
    }
    const selectors = prelude.split(',').map((s) => selectorOf(s.trim(), prefix, problems))
    const kept = declarations(prelude, body ?? '', problems)
    if (selectors.every(Boolean) && kept.length) out += `${selectors.join(',')}{${kept.join(';')}}`
  }
  return out
}

/** The rules rewritten inside one cascade layer, and the problems: with any, there is no css. */
export function checkCss(text: string, prefix: string): { css: string; problems: string[] } {
  const problems: string[] = []
  if (text.length > CSS_LIMITS.bytes)
    return {
      css: '',
      problems: [`the stylesheet is ${text.length} bytes, over the ${CSS_LIMITS.bytes} limit`],
    }
  const counter = { rules: 0 }
  const inner = rules(text.replace(/\/\*[\s\S]*?\*\//g, ''), prefix, problems, false, counter)
  if (counter.rules > CSS_LIMITS.rules)
    problems.push(`${counter.rules} rules, over the ${CSS_LIMITS.rules} limit`)
  return { css: problems.length || !inner ? '' : `@layer skin{${inner}}`, problems }
}
