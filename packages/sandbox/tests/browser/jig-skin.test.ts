// The skins of Jigs, drawn in the page from real plugins: an SVG skin (Cascade) and an HTML skin
// (Canticle), operated as a person does, and what they set is the AudioParam of the node.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { loadJig } from '../../../plugins/src/jig.ts'
import { createJigGui, type Gui } from '../../../plugins-gui/src/jig-gui.ts'

let window_: Gui | undefined
let gui: HTMLElement | undefined
let node: Awaited<ReturnType<typeof loadJig>> | undefined
afterEach(() => {
  window_?.dispose()
  gui?.remove()
  window_ = gui = node = undefined
})

async function open(url: string) {
  const context = new AudioContext()
  node = await loadJig(context, url)
  window_ = (await createJigGui(node))!
  expect(window_).toBeDefined()
  gui = window_.element
  document.body.append(gui)
  const skin = gui.firstElementChild as HTMLElement
  return { context, skin, shadow: skin.shadowRoot! }
}

test('an SVG skin: controls over the drawing, set by the keyboard of the platform, drawn from the value applied', async () => {
  const { shadow } = await open('https://strandz.it/jigdaw/plugins/cascade/')
  const inputs = [...shadow.querySelectorAll<HTMLInputElement>('input.skin-input')]
  expect(inputs.length).toBeGreaterThan(2)
  // each has the name of its port, and a box that is placed over the drawing
  expect(inputs.every((i) => i.getAttribute('aria-label'))).toBe(true)
  await vi.waitFor(() =>
    expect(shadow.querySelector<HTMLElement>('.skin-hit')!.style.left).not.toBe(''),
  )
  const mix = shadow.querySelector<HTMLInputElement>('input[id$="skin-mix"]')!
  const param = node!.parameters.get('mix')!
  mix.value = String(param.maxValue)
  mix.dispatchEvent(new Event('input', { bubbles: true }))
  expect(param.value).toBe(param.maxValue)
  // what the AudioParam says moves the control, as when something else sets it
  param.value = param.minValue
  await vi.waitFor(() => expect(Number(mix.value)).toBe(param.minValue))
  // the knob is turned in the drawing
  expect(shadow.querySelectorAll('[transform*="rotate"]').length).toBeGreaterThan(0)
}, 30_000)

test('an HTML skin: native controls in a shadow root, named by the port, set the AudioParam', async () => {
  const { shadow } = await open('https://strandz.it/jigdaw/plugins/canticle/')
  const controls = [
    ...shadow.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'input[data-param], select[data-param]',
    ),
  ]
  expect(controls.length).toBeGreaterThan(5)
  expect(controls.every((c) => c.getAttribute('aria-label'))).toBe(true)
  const range = controls.find((c): c is HTMLInputElement => c.type === 'range')!
  const symbol = range.getAttribute('data-param')!
  const param = node!.parameters.get(symbol)!
  range.value = String(param.maxValue)
  range.dispatchEvent(new Event('input', { bubbles: true }))
  expect(param.value).toBe(param.maxValue)
  const select = controls.find((c): c is HTMLSelectElement => c.tagName === 'SELECT')
  if (select) {
    expect(select.options.length).toBeGreaterThan(1)
    select.value = select.options[1]!.value
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(node!.parameters.get(select.getAttribute('data-param')!)!.value).toBe(
      Number(select.options[1]!.value),
    )
  }
}, 30_000)

// hostile skins, each refused for its reason
import { buildHtmlSkin, SkinError } from '../../../plugins-gui/src/jig-skin-html.ts'
import { buildArtwork } from '../../../plugins-gui/src/jig-skin-svg.ts'

const html = (body: string, style = '') =>
  `<!doctype html><html><head>${style}</head><body>${body}</body></html>`
test.each([
  ['a script', html('<div><script>alert(1)</script></div>'), /script/],
  ['an event attribute', html('<div onclick="x()">a</div>'), /onclick/],
  ['an image', html('<img src="https://x.test/a.png">'), /img/],
  ['a link', html('<a href="https://x.test/">a</a>'), /<a>/],
  ['an input without a port', html('<input type="range">'), /without data-param/],
  [
    'a url()',
    html(
      '<div class="a"></div>',
      '<style>@layer skin{.a{color:red;background-color:url(x)}}</style>',
    ),
    /character|refused function/,
  ],
  [
    'an import',
    html(
      '<div></div>',
      '<style>@import "https://x.test/a.css"; @layer skin{div{color:red}}</style>',
    ),
    /@import/,
  ],
  [
    'a rule outside the layer',
    html('<div class="a"></div>', '<style>.a{color:red}</style>'),
    /outside @layer skin/,
  ],
  [
    'fixed position',
    html('<div class="a"></div>', '<style>@layer skin{.a{position:fixed}}</style>'),
    /position fixed/,
  ],
  [
    ':has',
    html('<div class="a"></div>', '<style>@layer skin{.a:has(b){color:red}}</style>'),
    /:has is not allowed/,
  ],
])('an HTML skin with %s is refused', (_name, text, reason) => {
  expect(() => buildHtmlSkin(text, [], 'p-')).toThrow(SkinError)
  expect(() => buildHtmlSkin(text, [], 'p-')).toThrow(reason)
})

test('an HTML skin that binds a port that is not there, or of the wrong kind, is left out, and the rest is drawn', () => {
  const ports = [
    {
      symbol: 'a',
      name: 'A',
      min: 0,
      max: 1,
      default: 0,
      index: 0,
      type: 'float',
      properties: [],
      scalePoints: [],
    },
  ] as never
  const built = buildHtmlSkin(
    html(
      '<div><input type="range" data-param="a"><input type="range" data-param="nope"><input type="checkbox" data-param="a"></div>',
    ),
    ports,
    'p-',
  )
  // only the slider of `a` is drawn
  expect(built.controls.map((c) => c.port.symbol)).toEqual(['a'])
  expect(built.omitted.map((o) => o.reason)).toEqual([
    expect.stringContaining('names no port'),
    expect.stringContaining('cannot set a'),
  ])
})

const svg = (inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`
test.each([
  ['a script', svg('<script>alert(1)</script>'), /<script>/],
  ['a foreignObject', svg('<foreignObject/>'), /foreignObject/],
  ['an event attribute', svg('<rect onload="x()"/>'), /onload/],
  ['an href that leaves the file', svg('<use href="https://x.test/a.svg#a"/>'), /leaves the file/],
  ['a url() that leaves the file', svg('<rect fill="url(https://x.test/a)"/>'), /url\(\) leaves/],
  ['an id twice', svg('<g id="a"/><g id="a"/>'), /used twice/],
  ['a style element', svg('<style>*{}</style>'), /<style>/],
])('SVG artwork with %s is refused', (_name, text, reason) => {
  expect(() => buildArtwork(text, 'p-')).toThrow(reason)
})

test('SVG artwork drops what is of another namespace and renames ids and references', () => {
  const art = buildArtwork(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:i="http://inkscape.org/" viewBox="0 0 10 10"><i:data id="x"/><defs><linearGradient id="g"/></defs><rect id="r" fill="url(#g)"/><use href="#r"/></svg>`,
    'p-',
  )
  expect(art.svg.querySelector('rect')!.getAttribute('fill')).toBe('url(#p-g)')
  expect(art.svg.querySelector('rect')!.id).toBe('p-r')
  expect(art.svg.querySelector('use')!.getAttribute('href')).toBe('#p-r')
  expect(art.svg.textContent).toBe('')
  expect(art.ids.has('x')).toBe(false)
})

const panelOf = () => (gui!.firstElementChild as HTMLElement).shadowRoot!

test('a plugin with no skin and no editor gets one panel from its ports, in their order: knobs, lists and boxes (JigString)', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigstring/')
  const root = panelOf()
  const ports = node!.profile.ports
  const cells = [...root.querySelectorAll('.control')]
  expect(cells.map((c) => c.querySelector('label')!.textContent)).toEqual(ports.map((p) => p.name))
  expect(root.querySelectorAll('.control-dial').length).toBe(
    ports.filter((p) => p.scalePoints.length === 0).length,
  )
  const select = root.querySelector<HTMLSelectElement>('select[id$="-excitation"]')!
  expect([...select.options].map((o) => o.textContent)).toEqual(['Pluck', 'Bow', 'Hammer'])
  select.value = '2'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  expect(node!.parameters.get('excitation')!.value).toBe(2)
  // a port that is felt by ratios turns on a scale of logarithms: the middle of the knob is the geometric mean
  const param = node!.parameters.get('decay')!
  param.value = Math.sqrt(param.minValue * param.maxValue)
  const cell = root.querySelector('input[id$="-decay"]')!.closest('.control')!
  await vi.waitFor(() =>
    expect(cell.querySelector('output')!.textContent).toBe(`${Math.round(param.value)} %`),
  )
  const turn = cell.querySelector('line')!.getAttribute('transform')
  expect(Number(/rotate\((-?[\d.e-]+)/.exec(turn!)![1])).toBeCloseTo(0, 0)
}, 30_000)

/** The room between the name of a control and what sets it. */
const gap = (cell: Element, widget: string) =>
  cell.querySelector(widget)!.getBoundingClientRect().top -
  cell.querySelector('label')!.getBoundingClientRect().bottom

test('the lists are dark, as the page is, whatever the system says, and their arrow has room', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigstring/')
  const select = panelOf().querySelector<HTMLSelectElement>('select[id$="-excitation"]')!
  const style = getComputedStyle(select)
  expect(style.colorScheme).toBe('dark')
  expect(style.appearance).toBe('none')
  expect(Number.parseFloat(style.paddingRight)).toBeGreaterThanOrEqual(28)
  expect(style.backgroundPositionX).toMatch(/right 12px|calc\(100% - 12px\)|100%/)
})

test('a knob follows the pointer out of its area: the pointer is held by it', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigstring/')
  const dial = panelOf().querySelector<HTMLElement>('.dial')!
  const held = vi.spyOn(dial, 'setPointerCapture').mockImplementation(() => {})
  dial.dispatchEvent(
    new PointerEvent('pointerdown', { button: 0, pointerId: 7, clientY: 100, bubbles: true }),
  )
  expect(held).toHaveBeenCalledWith(7)
  // a move that is on the control itself, wherever it is
  const input = dial.querySelector('input')!
  const before = Number(input.value)
  dial.dispatchEvent(
    new PointerEvent('pointermove', { pointerId: 7, clientY: -900, bubbles: true }),
  )
  expect(Number(input.value)).not.toBe(before)
  dial.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, bubbles: true }))
})

test('the editor of a plugin is shown after the controls that are made from its ports, which it does not replace (JigDelay)', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
  const kids = [...gui!.children] as HTMLElement[]
  // the controls, the line for what a control does, then the editor, whose height is its own
  expect(kids.map((k) => (k.shadowRoot ? 'panel' : k.tagName))).toEqual(['panel', 'DIV', 'IFRAME'])
  const root = kids[0]!.shadowRoot!
  // a list is two cells of the knobs, a box one, and they are in the order of the ports
  expect(root.querySelector('.control-selector select')).not.toBeNull()
  expect(root.querySelector('.control-switch input[type=checkbox]')).not.toBeNull()
  expect(root.querySelector('style')!.textContent!.replaceAll(' ', '')).toContain(
    'repeat(7,minmax(0,1fr))',
  )
  const names = [...root.querySelectorAll('.control label')].map((l) => l.textContent)
  expect(names).toEqual(node!.profile.ports.map((p) => p.name))
}, 30_000)

const APP = {
  '--font': '"Test Sans", sans-serif',
  '--text': '#112233',
  '--text-dim': '#445566',
  '--row-active': '#ff0066',
  '--menu-rule': '#ddeeff',
  '--page-bg': '#010203',
}
const setApp = () => {
  for (const [k, v] of Object.entries(APP)) document.documentElement.style.setProperty(k, v)
}
const clearApp = () => {
  for (const k of Object.keys(APP)) document.documentElement.style.removeProperty(k)
}

test('the colours and the font of the page (the app gives its own) are those of the controls and of the editor that names its colours as variables', async () => {
  setApp()
  try {
    await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
    const root = panelOf()
    const css = root.querySelector('style')!.textContent!
    expect(css).toContain('accent-color:#ff0066')
    expect(css).toContain('color:#112233')
    expect(css).toContain('font-family:var(--font')
    expect(css).toContain('outline:1px dashed var(--text-dim')
    expect(css).not.toMatch(/monospace|[^-]serif/)
    expect(root.querySelector('path[stroke="#ddeeff"]')).not.toBeNull()
    expect(root.querySelector('path[stroke="#ff0066"]')).not.toBeNull()
    const page = (gui!.lastElementChild as HTMLIFrameElement).srcdoc
    expect(page).toContain('--accent:#ff0066')
    expect(page).toContain('--cut:#ff0066')
    // after the styles of the page, which have their own
    expect(page.lastIndexOf('--accent:#ff0066')).toBeGreaterThan(page.indexOf('--accent:#3d8bfd'))
  } finally {
    clearApp()
  }
}, 30_000)

test('in a page that gives no colours the editor is left as its plugin made it', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
  const editor = gui!.lastElementChild as HTMLIFrameElement
  expect(editor.tagName).toBe('IFRAME')
  expect(editor.srcdoc.match(/--accent:/g)!.length).toBe(1)
})

test('a name is as far from a list as from a knob, a cell is as wide as the others, and the line for the hint has room for two lines', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
  const root = panelOf()
  const [, line] = [...gui!.children] as HTMLElement[]
  const list = root.querySelector('.control-selector')!
  const knob = root.querySelector('.control-dial')!
  expect(Math.abs(gap(list, '.widget') - gap(knob, '.widget'))).toBeLessThan(1)
  expect(list.getBoundingClientRect().height).toBeCloseTo(knob.getBoundingClientRect().height, 0)
  const one = knob.getBoundingClientRect().width
  expect(list.getBoundingClientRect().width).toBeCloseTo(2 * one, 0)
  const lineHeight = Number.parseFloat(getComputedStyle(line!).lineHeight)
  expect(line!.getBoundingClientRect().height).toBeGreaterThanOrEqual(2 * lineHeight)
  // what a list shows is not written again under it
  expect(list.querySelector('output')!.textContent).toBe('')
}, 30_000)

test('the line says what a control does, for a list and for a knob, and does not change its height', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
  const root = panelOf()
  const line = gui!.children[1] as HTMLElement
  const empty = line.getBoundingClientRect().height
  const mode = root.querySelector<HTMLSelectElement>('select[id$="-mode"]')!
  mode.closest('.control')!.dispatchEvent(new Event('pointerenter'))
  expect(line.textContent).toContain('Ping-pong alternates')
  mode.closest('.control')!.dispatchEvent(new Event('pointerleave'))
  expect(line.textContent).toBe('')
  root.querySelector('.control-dial')!.dispatchEvent(new Event('pointerenter'))
  expect(line.textContent!.length).toBeGreaterThan(0)
  expect(Math.abs(line.getBoundingClientRect().height - empty)).toBeLessThan(1)
}, 30_000)

test('a knob of a port that is felt by ratios is not snapped to a step of a 200th of its range (Time (ms): 1, 21, 41 ...)', async () => {
  await open('https://strandz.it/jig-essentials/plugins/jigdelay/')
  const root = panelOf()
  const time = root.querySelector<HTMLInputElement>('input[id$="-time_ms"]')!
  expect(time.step).toBe('any')
  for (const value of [1.5, 7.3, 14, 21, 96.4]) {
    time.value = String(value)
    time.dispatchEvent(new Event('input', { bubbles: true }))
    expect(node!.parameters.get('time_ms')!.value).toBeCloseTo(value, 3)
  }
  // a port that is felt by distance has its step
  const feedback = root.querySelector<HTMLInputElement>('input[id$="-feedback"]')!
  expect(feedback.step).not.toBe('any')
}, 30_000)
