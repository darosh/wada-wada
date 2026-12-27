// An HTML skin (html-skins.md of the spec): a panel that is data, made of markup and a stylesheet, which
// the host draws in its own document. The file is never inserted: it is parsed as an inert document,
// read once, and what reaches the page is what is built here from a list of what is allowed. Nothing is
// written out and parsed again. A skin with anything outside the lists is refused whole, naming the
// element; a binding that the profile cannot honour is left out and reported.
//
// Ported from Jiggy (https://github.com/danja/jiggy, Apache-2.0), src/ui/HtmlSkin.js and HtmlSkinPanel.js,
// without the drag of the slider and the fall back to generated controls at a narrow width.
import type { JigPort } from '@wada-wada/plugins'
import { checkCss, ELEMENTS } from './jig-skin-css.ts'
import { formatValue, spokenValue, widgetOf } from './jig-text.ts'

export const HTML_SKIN_LIMITS = { bytes: 256 * 1024, elements: 2000 }

/** A skin that is refused: every reason found, each naming where. */
export class SkinError extends Error {
  problems: string[]
  constructor(problems: string[]) {
    super(problems.length === 1 ? problems[0] : `${problems[0]} (and ${problems.length - 1} more)`)
    this.name = 'SkinError'
    this.problems = problems
  }
}

const ATTRIBUTES = new Set([
  'class',
  'id',
  'lang',
  'title',
  'aria-hidden',
  'data-param',
  'data-param-name',
  'data-param-text',
  'data-param-help',
])
// a button's type is allowed because authors write it, and it is made `button` whatever it said
const PER_ELEMENT: Record<string, string[]> = { input: ['type'], label: ['for'], button: ['type'] }
const BOUND = ['data-param', 'data-param-name', 'data-param-text']
const KIND: Record<string, string> = {
  range: 'dial',
  checkbox: 'switch',
  select: 'selector',
  button: 'button',
}

/** `div[2] > section[1] > input[1]`: the element and where it is. */
function where(el: Element): string {
  const path: string[] = []
  for (
    let node: Element | null = el;
    node && node.tagName !== 'BODY' && node.tagName !== 'HTML';
    node = node.parentElement
  ) {
    const same = [...(node.parentElement?.children ?? [])].filter(
      (s) => s.tagName === node!.tagName,
    )
    path.unshift(`${node.tagName.toLowerCase()}[${same.indexOf(node) + 1}]`)
  }
  return path.join(' > ') || 'body'
}

function kindOf(el: Element): string | null {
  const tag = el.tagName.toLowerCase()
  return tag === 'select' || tag === 'button'
    ? tag
    : tag === 'input'
      ? el.getAttribute('type')
      : null
}

interface Checked {
  problems: string[]
  omitted: { element: string; reason: string }[]
  css: string
}

function checkElement(
  el: Element,
  ids: Set<string>,
  bySymbol: Map<string, JigPort>,
  into: Checked,
) {
  const tag = el.tagName.toLowerCase()
  const at = where(el)
  if (tag === 'style') return
  if (!ELEMENTS.has(tag)) {
    into.problems.push(`${at}: <${tag}> is not an allowed element`)
    return
  }
  for (const attribute of el.getAttributeNames())
    if (!ATTRIBUTES.has(attribute) && !(PER_ELEMENT[tag] ?? []).includes(attribute))
      into.problems.push(`${at}: ${attribute} is not an allowed attribute on <${tag}>`)
  if (tag === 'label' && el.hasAttribute('for') && !ids.has(el.getAttribute('for')!))
    into.problems.push(`${at}: for="${el.getAttribute('for')}" names no element of this file`)
  checkControl(el, tag, at, into)
  checkBindings(el, at, bySymbol, into)
}

/** What a control may be: an input is a range or a box, and each has a parameter to set, and a list gets its options from the host. */
function checkControl(el: Element, tag: string, at: string, into: Checked) {
  if (tag === 'input') {
    const type = el.getAttribute('type')
    if (type !== 'range' && type !== 'checkbox')
      into.problems.push(`${at}: <input type=${type}> is not allowed`)
  }
  if ((tag === 'input' || tag === 'select' || tag === 'button') && !el.hasAttribute('data-param'))
    into.problems.push(`${at}: <${tag}> without data-param is not allowed`)
  if (tag === 'select' && el.querySelector('option'))
    into.problems.push(`${at}: <select> has option children, which the host makes`)
}

/** The ports that an element names must be of the plugin, and be of a kind that the element can set. */
function checkBindings(el: Element, at: string, bySymbol: Map<string, JigPort>, into: Checked) {
  for (const attribute of BOUND) {
    const symbol = el.getAttribute(attribute)
    if (symbol === null) continue
    const port = bySymbol.get(symbol)
    if (!port) {
      into.omitted.push({
        element: at,
        reason: `${attribute}="${symbol}" names no port of this plugin`,
      })
      continue
    }
    const kind = kindOf(el)
    if (attribute === 'data-param' && kind && KIND[kind] && KIND[kind] !== widgetOf(port))
      into.omitted.push({
        element: at,
        reason: `a ${kind} cannot set ${symbol}, which is a ${widgetOf(port)}`,
      })
  }
}

export function checkHtmlSkin(doc: Document, ports: JigPort[], prefix: string): Checked {
  const into: Checked = { problems: [], omitted: [], css: '' }
  const bySymbol = new Map(ports.map((p) => [p.symbol, p]))
  const head = [...(doc.head?.children ?? [])]
  if (!doc.body) return { ...into, problems: ['the skin has no body'] }
  for (const el of head) {
    const tag = el.tagName.toLowerCase()
    if (tag !== 'style' && tag !== 'title') into.problems.push(`head > ${tag} is not allowed`)
  }
  const elements = [...doc.body.querySelectorAll('*')]
  if (elements.length + head.length > HTML_SKIN_LIMITS.elements)
    into.problems.push(`${elements.length} elements, over the ${HTML_SKIN_LIMITS.elements} limit`)
  const styles = [
    ...head.filter((e) => e.tagName === 'STYLE'),
    ...elements.filter((e) => e.tagName === 'STYLE'),
  ]
  if (styles.length > 1)
    into.problems.push(`${styles.length} style elements, at most one is allowed`)
  const ids = new Set(elements.map((e) => e.getAttribute('id')).filter((id): id is string => !!id))
  for (const el of elements) checkElement(el, ids, bySymbol, into)
  if (styles.length === 1) {
    const checked = checkCss(styles[0]!.textContent ?? '', prefix)
    into.css = checked.css
    for (const p of checked.problems) into.problems.push(`style: ${p}`)
  }
  return into
}

interface Built {
  root: HTMLElement
  css: string
  controls: { element: HTMLElement; port: JigPort; kind: string | null }[]
  texts: { element: HTMLElement; symbol: string }[]
  names: { element: HTMLElement; symbol: string }[]
  help: HTMLElement[]
  omitted: { element: string; reason: string }[]
}

/** The nodes of the skin, copied from what is allowed. Throws a `SkinError` naming every reason when it breaks a rule. */
export function buildHtmlSkin(text: string, ports: JigPort[], prefix: string): Built {
  if (text.length > HTML_SKIN_LIMITS.bytes)
    throw new SkinError([
      `the skin is ${text.length} bytes, over the ${HTML_SKIN_LIMITS.bytes} limit`,
    ])
  const doc = new DOMParser().parseFromString(text, 'text/html')
  const { problems, omitted, css } = checkHtmlSkin(doc, ports, prefix)
  if (problems.length) throw new SkinError(problems)
  const bySymbol = new Map(ports.map((p) => [p.symbol, p]))
  const dropped = new Set(omitted.map((o) => o.element))
  const built: Built = {
    root: document.createElement('div'),
    css,
    controls: [],
    texts: [],
    names: [],
    help: [],
    omitted,
  }
  built.root.className = 'html-skin'

  /** A copy of an element that is allowed: its attributes, with the ids that the skin names made its own, and a button that is no submit. */
  const clone = (source: HTMLElement, at: string) => {
    const tag = source.tagName.toLowerCase()
    const made = document.createElement(tag)
    for (const name of source.getAttributeNames()) {
      const value = source.getAttribute(name)!
      made.setAttribute(name, name === 'id' || name === 'for' ? `${prefix}${value}` : value)
    }
    // never a submit button: a skin has no form to send
    if (tag === 'button') made.setAttribute('type', 'button')
    if (dropped.has(at)) for (const a of BOUND) made.removeAttribute(a)
    return made
  }
  /** What the host needs to know of an element that it copied: the control that sets a port, the text that shows a value, the name and the help. */
  const note = (source: HTMLElement, made: HTMLElement, at: string) => {
    const symbol = source.getAttribute('data-param')
    if (symbol !== null && bySymbol.has(symbol))
      built.controls.push({ element: made, port: bySymbol.get(symbol)!, kind: kindOf(source) })
    if (source.hasAttribute('data-param-text') && !dropped.has(at))
      built.texts.push({ element: made, symbol: source.getAttribute('data-param-text')! })
    if (source.hasAttribute('data-param-name') && !dropped.has(at))
      built.names.push({ element: made, symbol: source.getAttribute('data-param-name')! })
    if (source.hasAttribute('data-param-help')) built.help.push(made)
  }
  const copy = (from: Element, into: HTMLElement) => {
    for (const child of from.childNodes) {
      if (child.nodeType === 3) {
        into.append(document.createTextNode(child.textContent ?? ''))
        continue
      }
      if (child.nodeType !== 1 || (child as Element).tagName === 'STYLE') continue
      const source = child as HTMLElement
      const at = where(source)
      // a binding that cannot be honoured: the control is left out, and its label stays, as text
      if (dropped.has(at) && source.hasAttribute('data-param')) continue
      const made = clone(source, at)
      into.append(made)
      note(source, made, at)
      const tag = made.tagName.toLowerCase()
      if (tag !== 'select' && tag !== 'input') copy(source, made)
    }
  }
  copy(doc.body, built.root)
  return built
}

// the rules of the host, unlayered, so they win over every declaration of the author in the `skin` layer
const HOST_SHEET = [
  // the font of the app (given to the page of the frame as `--font`), and its way of showing the focus: thin and dashed
  ':host{display:block;contain:layout paint style;isolation:isolate;container-type:inline-size;font-family:var(--font,system-ui,sans-serif)}',
  'select,input,button,output{font-family:inherit}',
  'input[type=range],select{min-height:44px}',
  'input[type=checkbox]{min-width:44px;min-height:44px}',
  'select{font-size:max(16px,1em)}',
  'input:focus-visible,select:focus-visible{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}',
  '.control-help{min-height:1.4em;margin:6px 0 0}',
  '.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
].join('')

export interface SkinPanel {
  element: HTMLElement
  /** The value that the host applied: the controls move here, and never in their own event. */
  update(symbol: string, value: number): void
  /** The symbols of the ports that it draws. */
  bound: Set<string>
  /** What the author did that is not honoured. */
  warnings: string[]
  /** Places what needs a layout, once the element is in the document and when it changes size. */
  fit?(): void
}

/** Makes what sets a port set it: a list of the named values, a box that is on or off, or a range. `onValue` is told what to show when the value is applied. */
function bindControl(
  kind: string | null,
  element: HTMLElement,
  port: JigPort,
  onChange: (symbol: string, value: number) => void,
  onValue: (symbol: string, fn: (value: number) => void) => void,
) {
  if (kind === 'select') {
    const select = element as HTMLSelectElement
    select.replaceChildren(
      ...port.scalePoints.map((p) =>
        Object.assign(document.createElement('option'), {
          value: String(p.value),
          textContent: p.label,
        }),
      ),
    )
    select.addEventListener('change', () => onChange(port.symbol, Number(select.value)))
    onValue(port.symbol, (value) => {
      for (const option of select.options) option.selected = option.value === String(value)
    })
  } else if (kind === 'checkbox') {
    const box = element as HTMLInputElement
    box.addEventListener('change', () => onChange(port.symbol, box.checked ? port.max : port.min))
    onValue(port.symbol, (value) => (box.checked = value >= (port.min + port.max) / 2))
  } else {
    const range = element as HTMLInputElement
    range.min = String(port.min)
    range.max = String(port.max)
    range.step = String((port.max - port.min) / 200)
    range.addEventListener('input', () => onChange(port.symbol, Number(range.value)))
    onValue(port.symbol, (value) => {
      range.value = String(Math.min(port.max, Math.max(port.min, value)))
      range.setAttribute('aria-valuetext', spokenValue(port, value))
    })
  }
}

/** What a port says of itself is read by a screen reader with the control, as a text that is not seen. */
function describeBy(element: HTMLElement, port: JigPort) {
  const words = document.createElement('span')
  words.className = 'visually-hidden'
  words.id = `${element.id}-help`
  words.textContent = port.comment ?? ''
  element.after(words)
  element.setAttribute('aria-describedby', words.id)
}

/** The panel of an HTML skin, in a shadow root, operating `onChange(symbol, value)`. */
export function createHtmlSkinPanel(
  text: string,
  ports: JigPort[],
  onChange: (symbol: string, value: number) => void,
  scope: string,
  /** Where the description of a port is shown, when the owner has one line for all its panels. */
  help?: (port: JigPort | null) => void,
): SkinPanel {
  const skin = buildHtmlSkin(text, ports, `${scope}-`)
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  const sheet = document.createElement('style')
  sheet.textContent = `${skin.css}${HOST_SHEET}`
  shadow.append(sheet, skin.root)

  const bySymbol = new Map(ports.map((p) => [p.symbol, p]))
  const bound = new Set<string>()
  const warnings = skin.omitted.map((o) => `${o.element}: ${o.reason}`)
  const setters = new Map<string, ((value: number) => void)[]>()
  const onValue = (symbol: string, fn: (value: number) => void) =>
    setters.set(symbol, [...(setters.get(symbol) ?? []), fn])

  // help is the host's: one line that follows the pointer and the focus
  let focused: JigPort | null = null
  const lines = help
    ? []
    : skin.help.length
      ? skin.help
      : [Object.assign(document.createElement('p'), { className: 'control-help' })]
  if (!help && !skin.help.length) skin.root.append(lines[0]!)
  for (const line of lines) line.setAttribute('aria-hidden', 'true')
  const showHelp = (port: JigPort | null) => {
    help?.(port)
    for (const line of lines) {
      line.replaceChildren()
      if (!port?.comment) continue
      const name = document.createElement('b')
      name.textContent = port.name
      line.append(name, document.createTextNode(` ${port.comment}`))
    }
  }
  for (const { element, symbol } of skin.names)
    element.textContent = bySymbol.get(symbol)?.name ?? symbol

  const labelFor = new Map(
    [...skin.root.querySelectorAll('label[for]')].map((l) => [l.getAttribute('for'), l]),
  )
  const namedByHost = new Set(skin.names.map((n) => n.element))
  for (const { element, port, kind } of skin.controls) {
    // a trigger is a button, and a parameter is not pressed
    if (kind === 'button') {
      element.remove()
      continue
    }
    bound.add(port.symbol)
    const label = labelFor.get(element.getAttribute('id'))
    if (
      label &&
      !namedByHost.has(label as HTMLElement) &&
      label.textContent?.trim() &&
      !port.name.toLowerCase().includes(label.textContent.trim().toLowerCase())
    )
      warnings.push(
        `the label "${label.textContent.trim()}" is not part of the name of the port, "${port.name}"`,
      )
    element.setAttribute('aria-label', port.name)
    if (!element.id) element.id = `${scope}-skin-${port.symbol}`
    bindControl(kind, element, port, onChange, onValue)
    if (port.comment) {
      describeBy(element, port)
      element.addEventListener('pointerenter', () => showHelp(port))
      element.addEventListener('pointerleave', () => showHelp(focused))
      element.addEventListener('focus', () => showHelp((focused = port)))
      element.addEventListener('blur', () => showHelp((focused = null)))
      element.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).key === 'Escape') showHelp(null)
      })
    }
  }
  for (const { element, symbol } of skin.texts) {
    const port = bySymbol.get(symbol)
    if (!port) continue
    // the control beside it reports the value already
    element.setAttribute('aria-hidden', 'true')
    onValue(symbol, (value) => (element.textContent = formatValue(port, value)))
  }
  return {
    element: host,
    bound,
    warnings,
    update: (symbol, value) => {
      for (const fn of setters.get(symbol) ?? []) fn(value)
    },
  }
}
