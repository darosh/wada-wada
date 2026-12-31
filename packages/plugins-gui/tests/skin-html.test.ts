import { describe, expect, test, vi } from 'vite-plus/test'
import {
  HTML_SKIN_LIMITS,
  SkinError,
  buildHtmlSkin,
  checkHtmlSkin,
  createHtmlSkinPanel,
} from '../src/jig-skin-html.ts'
import { bypass, gain, inside, insideAll, mode, port } from './fixtures.ts'

const ports = [gain, bypass, mode]
const html = (body: string, head = '') =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`
const problemsOf = (text: string) => {
  try {
    buildHtmlSkin(text, ports, 'p-')
  } catch (error) {
    expect(error).toBeInstanceOf(SkinError)
    return (error as SkinError).problems.join('\n')
  }
  throw new Error('the skin was not refused')
}

describe('SkinError', () => {
  test('says how many more there are', () => {
    expect(new SkinError(['a']).message).toBe('a')
    expect(new SkinError(['a', 'b', 'c']).message).toBe('a (and 2 more)')
  })
})

describe('buildHtmlSkin', () => {
  test('copies what is allowed and makes the ids its own', () => {
    const built = buildHtmlSkin(
      html(
        `<div class="row"><label for="g" data-param-name="gain">x</label><input id="g" type="range" data-param="gain"><output data-param-text="gain"></output><button type="submit" data-param="gain">t</button></div>`,
      ),
      ports,
      'p-',
    )
    expect(built.root.className).toBe('html-skin')
    expect(built.root.querySelector('label')!.getAttribute('for')).toBe('p-g')
    expect(built.root.querySelector('input')!.id).toBe('p-g')
    // a button is never of the kind of a port (a dial, a switch, a list), so it is left out and reported
    expect(built.controls.map((c) => c.kind)).toEqual(['range'])
    expect(built.omitted.map((o) => o.reason)).toEqual([
      'a button cannot set gain, which is a dial',
    ])
    expect(built.root.querySelector('button')).toBeNull()
    expect(built.texts).toHaveLength(1)
    expect(built.names).toHaveLength(1)
  })

  test('keeps text and drops comments', () => {
    const built = buildHtmlSkin(html('<p>hello <!-- no --><span>world</span></p>'), ports, 'p-')
    expect(built.root.textContent).toBe('hello world')
  })

  test('collects the elements that are help', () => {
    const built = buildHtmlSkin(html('<p data-param-help></p>'), ports, 'p-')
    expect(built.help).toHaveLength(1)
  })

  test('refuses elements, attributes and controls that are not allowed, naming where', () => {
    expect(problemsOf(html('<div><script>1</script></div>'))).toContain(
      'div[1] > script[1]: <script>',
    )
    expect(problemsOf(html('<div onclick="x()"></div>'))).toContain(
      'onclick is not an allowed attribute',
    )
    expect(problemsOf(html('<input type="text" data-param="gain">'))).toContain(
      '<input type=text> is not allowed',
    )
    expect(problemsOf(html('<input type="range">'))).toContain('without data-param')
    expect(problemsOf(html('<select data-param="mode"><option>a</option></select>'))).toContain(
      'option children',
    )
    expect(problemsOf(html('<label for="nope">x</label>'))).toContain('names no element')
  })

  test('refuses a head with more than styles', () => {
    expect(problemsOf(html('', '<link rel="stylesheet" href="x">'))).toContain(
      'head > link is not allowed',
    )
  })

  test('refuses more than one style, and a style that breaks the rules', () => {
    expect(problemsOf(html('', '<style></style><style></style>'))).toContain('2 style elements')
    expect(problemsOf(html('', '<style>.a{color:red}</style>'))).toContain(
      'style: .a: a rule outside',
    )
  })

  test('refuses a skin that is too big or has too many elements', () => {
    expect(problemsOf('x'.repeat(HTML_SKIN_LIMITS.bytes + 1))).toContain('over the')
    expect(problemsOf(html('<i></i>'.repeat(HTML_SKIN_LIMITS.elements + 1)))).toBeTruthy()
  })

  test('reports a binding that names no port, or a control of the wrong kind, and leaves it out', () => {
    const built = buildHtmlSkin(
      html(
        '<input type="range" data-param="nope"><input type="checkbox" data-param="gain"><span data-param-text="nope"></span><label for="k">k</label>',
        '',
      ).replace('<label', '<input id="k" type="range" data-param="gain"><label'),
      ports,
      'p-',
    )
    const reasons = built.omitted.map((o) => o.reason)
    expect(reasons).toContain('data-param="nope" names no port of this plugin')
    expect(reasons).toContain('a checkbox cannot set gain, which is a dial')
    // the controls that cannot be honoured are not copied; the text keeps no binding
    expect(built.root.querySelectorAll('input')).toHaveLength(1)
    expect(built.texts).toHaveLength(0)
  })

  test('a skin with no body is refused', () => {
    const doc = { body: null, head: null } as unknown as Document
    expect(checkHtmlSkin(doc, ports, 'p-').problems).toEqual(['the skin has no body'])
  })
})

const SKIN = html(
  `<div><label for="g">Gain</label><input id="g" type="range" data-param="gain">
   <span data-param-text="gain"></span><span data-param-name="gain"></span>
   <input id="b" type="checkbox" data-param="bypass"><select id="m" data-param="mode"></select>
   <button data-param="gain">trigger</button></div>`,
  '<style>@layer skin{.a{color:red}}</style>',
)

describe('createHtmlSkinPanel', () => {
  test('binds the controls to the ports, and reports what is changed by the person', () => {
    const changes: [string, number][] = []
    const panel = createHtmlSkinPanel(SKIN, ports, (s, v) => changes.push([s, v]), 'jig1')
    document.body.append(panel.element)
    expect([...panel.bound].toSorted()).toEqual(['bypass', 'gain', 'mode'])

    const range = inside<HTMLInputElement>(panel.element, 'input[type=range]')
    expect(range.min).toBe('-24')
    expect(range.max).toBe('6')
    expect(range.getAttribute('aria-label')).toBe('Gain')
    range.value = '-3'
    range.dispatchEvent(new Event('input'))

    const box = inside<HTMLInputElement>(panel.element, 'input[type=checkbox]')
    box.checked = true
    box.dispatchEvent(new Event('change'))
    box.checked = false
    box.dispatchEvent(new Event('change'))

    const select = inside<HTMLSelectElement>(panel.element, 'select')
    expect([...select.options].map((o) => o.textContent)).toEqual(['Low', 'Mid', 'High'])
    select.value = '2'
    select.dispatchEvent(new Event('change'))

    expect(changes).toEqual([
      ['gain', -3],
      ['bypass', 1],
      ['bypass', 0],
      ['mode', 2],
    ])
    panel.element.remove()
  })

  test('shows what is applied, as the host says it', () => {
    const panel = createHtmlSkinPanel(SKIN, ports, () => {}, 'jig2')
    panel.update('gain', -12)
    panel.update('bypass', 1)
    panel.update('mode', 1)
    panel.update('unknown', 1)
    expect(inside<HTMLInputElement>(panel.element, 'input[type=range]').value).toBe('-12')
    expect(inside(panel.element, 'input[type=range]').getAttribute('aria-valuetext')).toBe(
      '-12 decibels',
    )
    expect(inside<HTMLInputElement>(panel.element, 'input[type=checkbox]').checked).toBe(true)
    expect(inside<HTMLSelectElement>(panel.element, 'select').value).toBe('1')
    expect(inside(panel.element, '[data-param-text]').textContent).toBe('-12 dB')
    expect(inside(panel.element, '[data-param-text]').getAttribute('aria-hidden')).toBe('true')
    expect(inside(panel.element, '[data-param-name]').textContent).toBe('Gain')
    panel.update('bypass', 0)
    expect(inside<HTMLInputElement>(panel.element, 'input[type=checkbox]').checked).toBe(false)
    // a value out of the range is held to it
    panel.update('gain', 100)
    expect(inside<HTMLInputElement>(panel.element, 'input[type=range]').value).toBe('6')
  })

  test('takes a trigger out, as a parameter is not pressed', () => {
    const panel = createHtmlSkinPanel(SKIN, ports, () => {}, 'jig3')
    expect(insideAll(panel.element, 'button')).toHaveLength(0)
  })

  test('says what the author did that is not honoured', () => {
    const skin = html(
      '<label for="g">Volume</label><input id="g" type="range" data-param="gain"><input type="range" data-param="nope">',
    )
    const panel = createHtmlSkinPanel(skin, ports, () => {}, 'jig4')
    expect(panel.warnings).toEqual([
      expect.stringContaining('names no port of this plugin'),
      'the label "Volume" is not part of the name of the port, "Gain"',
    ])
  })

  test('does not warn of a label that is in the name, or one that the host names', () => {
    const skin = html(
      '<label for="g">gain</label><input id="g" type="range" data-param="gain"><label for="b" data-param-name="bypass">x</label><input id="b" type="checkbox" data-param="bypass">',
    )
    expect(createHtmlSkinPanel(skin, ports, () => {}, 'jig5').warnings).toEqual([])
  })

  test('gives an id to a control that has none', () => {
    const panel = createHtmlSkinPanel(
      html('<input type="range" data-param="gain">'),
      ports,
      () => {},
      'jig6',
    )
    expect(inside(panel.element, 'input').id).toBe('jig6-skin-gain')
  })

  test('describes a port that has a comment, to the screen reader and to the line of help', () => {
    const panel = createHtmlSkinPanel(
      html('<input id="g" type="range" data-param="gain"><p data-param-help></p>'),
      ports,
      () => {},
      'jig7',
    )
    const input = inside(panel.element, 'input')
    const words = inside(panel.element, '.visually-hidden')
    expect(input.getAttribute('aria-describedby')).toBe(words.id)
    expect(words.textContent).toBe('How loud.')
    const line = inside(panel.element, '[data-param-help]')
    expect(line.getAttribute('aria-hidden')).toBe('true')

    input.dispatchEvent(new Event('pointerenter'))
    expect(line.textContent).toBe('Gain How loud.')
    input.dispatchEvent(new Event('pointerleave'))
    expect(line.textContent).toBe('')
    input.dispatchEvent(new Event('focus'))
    input.dispatchEvent(new Event('pointerleave'))
    expect(line.textContent).toBe('Gain How loud.')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    expect(line.textContent).toBe('Gain How loud.')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(line.textContent).toBe('')
    input.dispatchEvent(new Event('blur'))
  })

  test('makes a line of help when the skin has none, and leaves it to the owner when it has one', () => {
    const own = createHtmlSkinPanel(
      html('<input id="g" type="range" data-param="gain">'),
      ports,
      () => {},
      'jig8',
    )
    expect(inside(own.element, '.control-help')).toBeTruthy()
    const help = vi.fn()
    const owned = createHtmlSkinPanel(
      html('<input id="g" type="range" data-param="gain">'),
      ports,
      () => {},
      'jig9',
      help,
    )
    expect(owned.element.shadowRoot!.querySelector('.control-help')).toBeNull()
    inside(owned.element, 'input').dispatchEvent(new Event('pointerenter'))
    expect(help).toHaveBeenCalledWith(gain)
  })

  test('has no help for a port that says nothing', () => {
    const quiet = port('q', { comment: undefined })
    const panel = createHtmlSkinPanel(
      html('<input id="q" type="range" data-param="q">'),
      [quiet],
      () => {},
      'jig10',
    )
    expect(panel.element.shadowRoot!.querySelector('.visually-hidden')).toBeNull()
  })

  test('refuses a skin that breaks the rules', () => {
    expect(() => createHtmlSkinPanel(html('<script></script>'), ports, () => {}, 'jig11')).toThrow(
      SkinError,
    )
  })
})
