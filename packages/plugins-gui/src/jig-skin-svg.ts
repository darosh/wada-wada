// An SVG skin (svg-skins.md of the spec): artwork in SVG, and a Turtle file that says which element sets
// which port. Data, with no code, so it is drawn in the document of the host. The artwork is never
// inserted: it is parsed as image/svg+xml and what reaches the page is built from a list of what is allowed.
// Under every drawn control is the platform's own, an `input` that is invisible and still focusable, so the
// role, the value, the keys and the focus order are not ours to build.
//
// Ported from Jiggy (https://github.com/danja/jiggy, Apache-2.0): src/ui/SkinArtwork.js, SkinPanel.js and
// rdf/SkinReader.js, without the fall back to generated controls where the drawing is too small to use.
import type { JigPort } from '@wada-wada/plugins'
import { readTurtle } from '@wada-wada/plugins'
import { SkinError, type SkinPanel } from './jig-skin-html.ts'
import { formatValue, spokenValue } from './jig-text.ts'

export const SVG_NS = 'http://www.w3.org/2000/svg'
export const SKIN_LIMITS = { bytes: 512 * 1024, elements: 5000 }
const JIG = 'http://purl.org/stuff/jigdaw/'

const ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'use',
])
const ATTRIBUTES = new Set([
  'id',
  'viewBox',
  'width',
  'height',
  'preserveAspectRatio',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'fr',
  'dx',
  'dy',
  'd',
  'points',
  'transform',
  'offset',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'clipPathUnits',
  'fill',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'clip-path',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stop-color',
  'stop-opacity',
  'opacity',
  'display',
  'visibility',
  'paint-order',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'style',
  'href',
])
// kept from a style attribute; the others are dropped, as an editor writes many and an unknown one does nothing
const STYLE_PROPERTIES = new Set(
  [...ATTRIBUTES].filter(
    (a) => a.includes('-') || ['fill', 'stroke', 'opacity', 'display', 'visibility'].includes(a),
  ),
)
const FRAGMENT = /^#([^\s()'"]+)$/
const URL_REFERENCE = /url\(\s*([^)]*?)\s*\)/gi

const unquote = (s: string) => s.replace(/^['"]|['"]$/g, '')

/** A value may name something only by a fragment of this file. */
function checkValue(value: string, at: string) {
  if (/javascript:|@import|expression\(/i.test(value))
    throw new SkinError([
      `an attribute value runs or imports code: ${value.slice(0, 40)} (at ${at})`,
    ])
  for (const m of value.matchAll(URL_REFERENCE))
    if (!FRAGMENT.test(unquote(m[1]!)))
      throw new SkinError([`a url() leaves the file: ${m[0]} (at ${at})`])
}

interface Artwork {
  svg: SVGElement
  /** Each author id, with the number of child elements that the copy has. */
  ids: Map<string, number>
  elements: Map<string, Element>
}

/** The nodes of the artwork, copied from what is allowed. Throws a `SkinError` for what is not. */
export function buildArtwork(text: string, prefix: string): Artwork {
  if (text.length > SKIN_LIMITS.bytes)
    throw new SkinError([`the artwork is ${text.length} bytes; the limit is ${SKIN_LIMITS.bytes}`])
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const failure = doc.getElementsByTagName('parsererror')[0]
  if (failure)
    throw new SkinError([
      `the artwork is not well formed XML: ${failure.textContent?.trim().split('\n')[0]}`,
    ])
  const root = doc.documentElement
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg')
    throw new SkinError(['the artwork root is not an svg element in the SVG namespace'])

  const ids = new Map<string, number>()
  const elements = new Map<string, Element>()
  let count = 0
  const rename = (value: string) =>
    value.replace(URL_REFERENCE, (all, ref: string) => {
      const m = FRAGMENT.exec(unquote(ref))
      return m ? `url(#${prefix}${m[1]})` : all
    })

  const copyAttribute = (attr: Attr, target: Element, at: string) => {
    const name = attr.localName
    // an attribute in a namespace (xmlns, inkscape:, xlink:) is dropped: xlink:href is no way round the href rule
    if (attr.namespaceURI && attr.namespaceURI !== SVG_NS) return
    if (/^on/i.test(name))
      throw new SkinError([`event attribute ${name} is not allowed (at ${at})`])
    if (!ATTRIBUTES.has(name)) return
    const value = attr.value
    if (name === 'href') {
      const m = FRAGMENT.exec(value)
      if (!m) throw new SkinError([`href "${value.slice(0, 40)}" leaves the file (at ${at})`])
      target.setAttribute('href', `#${prefix}${m[1]}`)
    } else if (name === 'style') {
      if (value.includes('\\'))
        throw new SkinError([`a style attribute uses a CSS escape (at ${at})`])
      checkValue(value, at)
      const kept = value
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .flatMap((decl) => {
          const i = decl.indexOf(':')
          const property = decl.slice(0, i).trim().toLowerCase()
          return i > 0 && STYLE_PROPERTIES.has(property)
            ? [`${property}:${rename(decl.slice(i + 1).trim())}`]
            : []
        })
      if (kept.length) target.setAttribute('style', kept.join(';'))
    } else {
      checkValue(value, at)
      if (name === 'id') {
        if (ids.has(value)) throw new SkinError([`the id "${value}" is used twice (at ${at})`])
        ids.set(value, 0)
        elements.set(value, target)
        target.setAttribute('id', prefix + value)
      } else target.setAttribute(name, rename(value))
    }
  }

  const copy = (source: Element, stack: string[]): Element | null => {
    const name = source.localName
    // a foreign namespace is how an editor keeps its own data: it does nothing here, and goes with its subtree
    if (source.namespaceURI !== SVG_NS) return null
    const at = stack.join(' > ')
    if (!ELEMENTS.has(name)) throw new SkinError([`<${name}> is not an allowed element (at ${at})`])
    if (++count > SKIN_LIMITS.elements)
      throw new SkinError([`the artwork has more than ${SKIN_LIMITS.elements} elements (at ${at})`])
    const target = document.createElementNS(SVG_NS, name)
    for (const attr of source.attributes) copyAttribute(attr, target, at)
    const counts = new Map<string, number>()
    for (const child of source.childNodes) {
      if (child.nodeType === 1) {
        const element = child as Element
        const n = (counts.get(element.localName) ?? 0) + 1
        counts.set(element.localName, n)
        const made = copy(element, [...stack, `${element.localName}[${n}]`])
        if (made) target.append(made)
      } else if (child.nodeType === 3 && ['text', 'tspan', 'title', 'desc'].includes(name))
        target.append(document.createTextNode(child.nodeValue ?? ''))
    }
    const authorId = source.getAttribute('id')
    if (authorId !== null && ids.has(authorId)) ids.set(authorId, target.children.length)
    return target
  }
  return { svg: copy(root, ['svg']) as SVGElement, ids, elements }
}

type Kind = 'rotary' | 'linear' | 'toggle' | 'selector' | 'readout'
export interface SkinControl {
  id: string
  kind: Kind | null
  boundSymbol: string | null
  element: string | null
  hitElement: string | null
  pivotElement: string | null
  trackElement: string | null
  angleMin: number | null
  angleMax: number | null
}
export interface SvgSkin {
  /** The IRI the document says it is. */
  base: string
  artwork: { location: string; integrity: string }
  controls: SkinControl[]
}

const KINDS: Record<string, Kind> = {
  [`${JIG}RotaryControl`]: 'rotary',
  [`${JIG}LinearControl`]: 'linear',
  [`${JIG}ToggleControl`]: 'toggle',
  [`${JIG}SelectorControl`]: 'selector',
  [`${JIG}ReadoutControl`]: 'readout',
}

/** What a skin document says: its artwork and its controls, in the order of their names (a skin states none). */
export function readSkin(text: string, retrieved: string): SvgSkin {
  const { triples, base } = readTurtle(text, retrieved)
  const get = (s: string, p: string) => triples.get(s)?.get(JIG + p) ?? []
  const str = (s: string, p: string) =>
    get(s, p).find((t) => typeof t === 'string') as string | undefined
  const num = (s: string, p: string) =>
    get(s, p).find((t) => typeof t === 'number') as number | undefined
  const iris = (s: string, p: string) =>
    get(s, p).flatMap((t) => (typeof t === 'object' ? [t.iri] : []))
  const art = iris(base, 'artwork')[0]
  const location = art ? iris(art, 'location')[0] : undefined
  const integrity = art ? str(art, 'integrity') : undefined
  if (!location || !integrity)
    throw new SkinError(['the skin names no artwork with a location and a digest'])
  const types = (iri: string) =>
    triples.get(iri)?.get('http://www.w3.org/1999/02/22-rdf-syntax-ns#type') ?? []
  const controls = iris(base, 'control')
    .map((id): SkinControl => ({
      id,
      kind:
        types(id).flatMap((t) =>
          typeof t === 'object' && KINDS[t.iri] ? [KINDS[t.iri]!] : [],
        )[0] ?? null,
      boundSymbol: str(id, 'boundSymbol') ?? null,
      element: str(id, 'element') ?? null,
      hitElement: str(id, 'hitElement') ?? null,
      pivotElement: str(id, 'pivotElement') ?? null,
      trackElement: str(id, 'trackElement') ?? null,
      angleMin: num(id, 'angleMin') ?? null,
      angleMax: num(id, 'angleMax') ?? null,
    }))
    .toSorted((a, b) => a.id.localeCompare(b.id))
  return { base, artwork: { location, integrity }, controls }
}

/** How many positions a port has, for a control that shows one child group for each. */
function stepsOf(port: JigPort): number | null {
  if (port.properties.includes('http://lv2plug.in/ns/lv2core#toggled')) return 2
  if (port.scalePoints.length > 0) return port.scalePoints.length
  const span = port.max - port.min
  return Number.isInteger(span) ? span + 1 : null
}

/** The controls that can be drawn, and the others with the reason: a control nobody can use is left out. */
export function checkSkin(skin: SvgSkin, artwork: Artwork, ports: JigPort[]) {
  const bySymbol = new Map(ports.map((p) => [p.symbol, p]))
  const omitted: { control: string; reason: string }[] = []
  const keep: SkinControl[] = []
  const bound = new Set<string>()
  for (const control of skin.controls) {
    const refuse = (reason: string) => omitted.push({ control: control.id, reason })
    const port = control.boundSymbol ? bySymbol.get(control.boundSymbol) : undefined
    if (control.kind === null) refuse('it has no control class')
    else if (!port) refuse(`the plugin declares no port "${control.boundSymbol}"`)
    else if (control.kind !== 'readout' && bound.has(port.symbol))
      refuse(`port "${port.symbol}" is already bound by an earlier control`)
    else {
      const named = [
        ['jig:element', control.element],
        ['jig:hitElement', control.hitElement],
        ['jig:pivotElement', control.pivotElement],
        ['jig:trackElement', control.trackElement],
      ] as const
      const missing = named
        .filter(([, id]) => id !== null && !artwork.ids.has(id))
        .map(([t, id]) => `${t} "${id}"`)
      if (control.element === null) missing.push('jig:element (none given)')
      if (missing.length) refuse(`the artwork has no element for ${missing.join(', ')}`)
      else if (control.kind === 'toggle' && artwork.ids.get(control.element!) !== 2)
        refuse(
          `a toggle needs 2 child groups and "${control.element}" has ${artwork.ids.get(control.element!)}`,
        )
      else if (control.kind === 'selector' && stepsOf(port) === null)
        refuse(`port "${port.symbol}" has no whole number of steps to choose between`)
      else if (control.kind === 'selector' && artwork.ids.get(control.element!) !== stepsOf(port))
        refuse(
          `a selector for "${port.symbol}" needs ${stepsOf(port)} child groups and "${control.element}" has ${artwork.ids.get(control.element!)}`,
        )
      else {
        if (control.kind !== 'readout') bound.add(port.symbol)
        keep.push(control)
      }
    }
  }
  return { keep, omitted }
}

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
/** A port that is felt by ratios (a frequency, a time) is turned on a scale of logarithms. */
export const isLog = (port: JigPort) =>
  port.min > 0 && port.properties.includes('http://lv2plug.in/ns/ext/port-props#logarithmic')
/** Where in its range a value is, from 0 to 1, and the value at such a place. */
export const fractionOf = (port: JigPort, value: number) =>
  port.max === port.min
    ? 0
    : clamp(
        isLog(port)
          ? Math.log(value / port.min) / Math.log(port.max / port.min)
          : (value - port.min) / (port.max - port.min),
        0,
        1,
      )
const valueAt = (port: JigPort, fraction: number) =>
  isLog(port)
    ? port.min * (port.max / port.min) ** fraction
    : port.min + fraction * (port.max - port.min)
const HOST_SHEET = [
  ':host{display:block;max-width:100%;font-family:var(--font,system-ui,sans-serif)}',
  '.skin{position:relative;width:100%;margin:0 auto}',
  '.skin svg{display:block;width:100%;height:auto}',
  '.skin-hit{position:absolute;transform:translate(-50%,-50%);min-width:44px;min-height:44px;touch-action:none;cursor:pointer}',
  // what is dragged says so: a toggle and a selector are only clicked
  '.skin-hit.drag-y{cursor:ns-resize}',
  '.skin-hit.drag-x{cursor:ew-resize}',
  // as the app shows the focus: thin and dashed
  '.skin-hit:focus-within{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}',
  '.skin-input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none}',
].join('')
// the turn is appended (it happens in the element's own coordinates, where its pivot is measured), the slide
// is prepended (it happens in those of the parent, along the track)
const withTurn = (base: string, turn: string) => [base, turn].filter(Boolean).join(' ')
const withSlide = (base: string, slide: string) => [slide, base].filter(Boolean).join(' ')

const TRAVEL = 160
const FINE = 6
/** A drag up is more, as every fader and knob agrees; Shift is fine. */
export function attachDrag(box: HTMLElement, input: HTMLInputElement, port: JigPort) {
  let dragging: { y: number; from: number; id: number } | null = null
  const move = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.id) return
    const moved = (dragging.y - event.clientY) / (event.shiftKey ? TRAVEL * FINE : TRAVEL)
    const next = valueAt(port, clamp(fractionOf(port, dragging.from) + moved, 0, 1))
    if (Number(input.value) === next) return
    input.value = String(next)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const end = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.id) return
    dragging = null
    box.removeEventListener('pointermove', move)
    box.removeEventListener('pointerup', end)
    box.removeEventListener('pointercancel', end)
  }
  box.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    dragging = { y: event.clientY, from: Number(input.value), id: event.pointerId }
    input.focus()
    event.preventDefault()
    // the pointer is held by the control, so the drag goes on where the pointer goes: out of the control, and out of the frame
    box.setPointerCapture(event.pointerId)
    box.addEventListener('pointermove', move)
    box.addEventListener('pointerup', end)
    box.addEventListener('pointercancel', end)
  })
}

/** A press on a linear control sets the value where the pointer is along the track, and a drag follows. */
function attachTrackDrag(
  box: HTMLElement,
  input: HTMLInputElement,
  port: JigPort,
  track: Element,
  horizontal: () => boolean,
) {
  let dragging = false
  const at = (event: PointerEvent) => {
    const r = track.getBoundingClientRect()
    const t = horizontal()
      ? (event.clientX - r.left) / r.width
      : (r.bottom - event.clientY) / r.height
    const next = valueAt(port, clamp(t, 0, 1))
    if (Number(input.value) === next) return
    input.value = String(next)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const move = (event: PointerEvent) => dragging && at(event)
  const end = () => {
    dragging = false
    box.removeEventListener('pointermove', move)
    box.removeEventListener('pointerup', end)
    box.removeEventListener('pointercancel', end)
  }
  box.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    dragging = true
    input.focus()
    event.preventDefault()
    at(event)
    // held by the control: the drag goes on out of it
    box.setPointerCapture(event.pointerId)
    box.addEventListener('pointermove', move)
    box.addEventListener('pointerup', end)
    box.addEventListener('pointercancel', end)
  })
}

/** A panel that is placed once it has a layout. */
export type SvgSkinPanel = SkinPanel & { fit(): void }

/** The panel of an SVG skin, in a shadow root, operating `onChange(symbol, value)`. */
const measure = (el: Element | undefined) => (el as SVGGraphicsElement | undefined)?.getBBox?.()
const place = (b: HTMLElement) =>
  [Number.parseFloat(b.style.top) || 0, Number.parseFloat(b.style.left) || 0] as const

export function createSvgSkinPanel(
  skin: SvgSkin,
  artworkText: string,
  ports: JigPort[],
  onChange: (symbol: string, value: number) => void,
  scope: string,
  /** Where the description of a port is shown, as for the lists. */
  help?: (port: JigPort | null) => void,
): SvgSkinPanel {
  const artwork = buildArtwork(artworkText, `${scope}-`)
  const { keep, omitted } = checkSkin(skin, artwork, ports)
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  const sheet = document.createElement('style')
  sheet.textContent = HOST_SHEET
  const wrap = document.createElement('div')
  wrap.className = 'skin'
  wrap.append(artwork.svg)
  shadow.append(sheet, wrap)
  // the viewBox width is the natural size in CSS pixels: the drawing shrinks to a narrow panel and is not drawn larger
  const viewBox = (artwork.svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (
    viewBox.length !== 4 ||
    !viewBox.every(Number.isFinite) ||
    viewBox[2]! <= 0 ||
    viewBox[3]! <= 0
  )
    throw new SkinError([
      'a skin artwork needs a viewBox, which is what the hit areas are placed by',
    ])
  wrap.style.maxWidth = `${viewBox[2]}px`
  const [vx, vy, vw, vh] = viewBox as [number, number, number, number]

  const byPort = new Map(ports.map((p) => [p.symbol, p]))
  const renderers = new Map<string, ((value: number) => void)[]>()
  const fitters: (() => void)[] = []
  const bound = new Set<string>()
  const render = (symbol: string, fn: (value: number) => void) =>
    renderers.set(symbol, [...(renderers.get(symbol) ?? []), fn])

  function hitArea(control: SkinControl, port: JigPort, input: HTMLInputElement) {
    const box = document.createElement('div')
    box.className = 'skin-hit'
    input.id = `${scope}-skin-${port.symbol}`
    input.className = 'skin-input'
    // the drawing holds a visible label, but nothing ties it to the control, so the name is stated here
    input.setAttribute('aria-label', port.name)
    box.append(input)
    wrap.append(box)
    if (help) {
      let focused = false
      box.addEventListener('pointerenter', () => help(port))
      box.addEventListener('pointerleave', () => help(focused ? port : null))
      input.addEventListener('focus', () => help(((focused = true), port)))
      input.addEventListener('blur', () => help(((focused = false), null)))
    }
    const target = artwork.elements.get(control.hitElement ?? control.element!)
    fitters.push(() => {
      const b = measure(target)
      if (!b || (!b.width && !b.height)) return
      box.style.left = `${((b.x + b.width / 2 - vx) / vw) * 100}%`
      box.style.top = `${((b.y + b.height / 2 - vy) / vh) * 100}%`
      box.style.width = `${(b.width / vw) * 100}%`
      box.style.height = `${(b.height / vh) * 100}%`
    })
    return box
  }
  const rangeInput = (port: JigPort, step?: number) => {
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(port.min)
    input.max = String(port.max)
    // a range that is felt by ratios has no step: one of a 200th of the whole range is 20 at the bottom of 1 to 4000
    input.step = isLog(port) ? 'any' : String(step ?? (port.max - port.min) / 200)
    input.value = String(port.default)
    input.addEventListener('input', () => onChange(port.symbol, Number(input.value)))
    return input
  }
  const again = (symbol: string, input: HTMLInputElement) =>
    fitters.push(() => {
      for (const f of renderers.get(symbol) ?? []) f(Number(input.value))
    })
  const fraction = fractionOf

  for (const control of keep) {
    const port = byPort.get(control.boundSymbol!)!
    const element = artwork.elements.get(control.element!)!
    if (control.kind === 'readout') {
      // the control beside it reports its own value, so this is not read out a second time
      element.setAttribute('aria-hidden', 'true')
      render(port.symbol, (v) => (element.textContent = formatValue(port, v)))
      continue
    }
    bound.add(port.symbol)
    if (control.kind === 'rotary') {
      const input = rangeInput(port)
      const box = hitArea(control, port, input)
      box.classList.add('drag-y')
      attachDrag(box, input, port)
      const base = element.getAttribute('transform') ?? ''
      const pivot = artwork.elements.get(control.pivotElement ?? control.element!)
      let centre = { x: 0, y: 0 }
      fitters.push(() => {
        const b = measure(pivot)
        if (b && (b.width || b.height)) centre = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      })
      render(port.symbol, (v) => {
        input.value = String(v)
        input.setAttribute('aria-valuetext', spokenValue(port, v))
        const angle =
          control.angleMin! + (control.angleMax! - control.angleMin!) * fraction(port, v)
        element.setAttribute(
          'transform',
          withTurn(base, `rotate(${angle} ${centre.x} ${centre.y})`),
        )
      })
      again(port.symbol, input)
    } else if (control.kind === 'linear') {
      const input = rangeInput(port)
      const box = hitArea(control, port, input)
      const track = artwork.elements.get(control.trackElement!)!
      const base = element.getAttribute('transform') ?? ''
      let travel = { dx: 0, dy: 0, horizontal: true }
      fitters.push(() => {
        const b = measure(track)
        if (!b || (!b.width && !b.height)) return
        const horizontal = b.width >= b.height
        box.classList.toggle('drag-x', horizontal)
        box.classList.toggle('drag-y', !horizontal)
        travel = { dx: horizontal ? b.width : 0, dy: horizontal ? 0 : -b.height, horizontal }
      })
      attachTrackDrag(box, input, port, track, () => travel.horizontal)
      render(port.symbol, (v) => {
        input.value = String(v)
        input.setAttribute('aria-valuetext', spokenValue(port, v))
        if (!travel.horizontal) input.setAttribute('aria-orientation', 'vertical')
        const f = fraction(port, v)
        element.setAttribute(
          'transform',
          withSlide(base, `translate(${travel.dx * f} ${travel.dy * f})`),
        )
      })
      again(port.symbol, input)
    } else if (control.kind === 'toggle') {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('role', 'switch')
      const box = hitArea(control, port, input)
      input.addEventListener('change', () =>
        onChange(port.symbol, input.checked ? port.max : port.min),
      )
      // the input takes no pointer, so the press is the box's
      box.addEventListener('click', (event) => {
        if (event.target === input) return
        input.focus()
        input.checked = !input.checked
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const [off, on] = [...element.children]
      render(port.symbol, (v) => {
        const isOn = v >= (port.min + port.max) / 2
        input.checked = isOn
        input.setAttribute('aria-checked', String(isOn))
        off?.setAttribute('display', isOn ? 'none' : 'inline')
        on?.setAttribute('display', isOn ? 'inline' : 'none')
      })
    } else if (control.kind === 'selector') {
      const steps = port.scalePoints.length ? port.scalePoints.map((p) => p.value) : null
      const count = steps ? steps.length : port.max - port.min + 1
      const input = document.createElement('input')
      input.type = 'range'
      input.min = '0'
      input.max = String(count - 1)
      input.step = '1'
      input.value = '0'
      const valueOf = (index: number) => (steps ? steps[index]! : port.min + index)
      input.addEventListener('input', () => onChange(port.symbol, valueOf(Number(input.value))))
      const box = hitArea(control, port, input)
      // a press steps to the next position, wrapping: a selector has no drag, and cycling reaches every one
      box.addEventListener('click', (event) => {
        if (event.target === input) return
        input.focus()
        input.value = String((Number(input.value) + 1) % count)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const groups = [...element.children]
      render(port.symbol, (v) => {
        const index = Math.max(0, steps ? steps.indexOf(v) : Math.round(v - port.min))
        input.value = String(index)
        for (const [i, g] of groups.entries())
          g.setAttribute('display', i === index ? 'inline' : 'none')
        input.setAttribute(
          'aria-valuetext',
          port.scalePoints[index]?.label ?? String(valueOf(index)),
        )
      })
    }
  }
  return {
    element: host,
    bound,
    warnings: omitted.map((o) => `${o.control}: ${o.reason}`),
    update: (symbol, value) => {
      for (const fn of renderers.get(symbol) ?? []) fn(value)
    },
    fit: () => {
      for (const fn of fitters) fn()
      // Tab goes through the controls the way the picture reads: rows from the top, left to right along a row
      const boxes = [...wrap.querySelectorAll<HTMLElement>('.skin-hit')]
      const sorted = boxes.toSorted((a, b) => {
        const [ay, ax] = place(a)
        const [by, bx] = place(b)
        return Math.abs(ay - by) < 2 ? ax - bx : ay - by
      })
      if (!sorted.every((b, i) => b === boxes[i])) for (const b of sorted) wrap.append(b)
    },
  }
}
