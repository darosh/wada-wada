import { afterEach, describe, expect, test } from 'vite-plus/test'
import {
  buildArtwork,
  checkSkin,
  createSvgSkinPanel,
  fractionOf,
  isLog,
  readSkin,
  type SvgSkinPanel,
} from '../src/jig-skin-svg.ts'
import { SkinError } from '../src/jig-skin-html.ts'
import { PROPS, bypass, cutoff, gain, inside, insideAll, mode, port } from './fixtures.ts'

const NS = 'xmlns="http://www.w3.org/2000/svg"'
const svg = (body: string, attrs = 'viewBox="0 0 200 100"') => `<svg ${NS} ${attrs}>${body}</svg>`
const ART = svg(`
  <g id="knob" transform="translate(0 0)"><circle id="face" cx="30" cy="30" r="20"/></g>
  <g id="fader"><rect id="cap" x="100" y="50" width="10" height="10"/></g>
  <rect id="track" x="100" y="10" width="80" height="10"/>
  <g id="tog"><g id="off"/><g id="on"/></g>
  <g id="sel"><g/><g/><g/></g>
  <text id="read">x</text>
  <rect id="hit" x="10" y="10" width="40" height="40"/>`)

const TTL = (controls: string) => `@base <https://example.org/skin.ttl> .
@prefix jig: <http://purl.org/stuff/jigdaw/> .
<> jig:artwork <#art> ; jig:control ${controls
  .split('|')
  .map((_, i) => `<#c${i}>`)
  .join(' , ')} .
<#art> jig:location <art.svg> ; jig:integrity "sha384-abc" .
${controls
  .split('|')
  .map((c, i) => `<#c${i}> ${c} .`)
  .join('\n')}`
const KNOB =
  'a jig:RotaryControl ; jig:boundSymbol "gain" ; jig:element "knob" ; jig:pivotElement "face" ; jig:hitElement "hit" ; jig:angleMin -135 ; jig:angleMax 135'
const FADER =
  'a jig:LinearControl ; jig:boundSymbol "cutoff" ; jig:element "cap" ; jig:trackElement "track" ; jig:angleMin 0 ; jig:angleMax 0'
const TOGGLE = 'a jig:ToggleControl ; jig:boundSymbol "bypass" ; jig:element "tog"'
const SELECTOR = 'a jig:SelectorControl ; jig:boundSymbol "mode" ; jig:element "sel"'
const READOUT = 'a jig:ReadoutControl ; jig:boundSymbol "gain" ; jig:element "read"'
const ports = [gain, cutoff, bypass, mode]

const refused = (text: string, part: string) => {
  try {
    buildArtwork(text, 'p-')
  } catch (error) {
    expect(error).toBeInstanceOf(SkinError)
    expect((error as SkinError).message).toContain(part)
    return
  }
  throw new Error('the artwork was not refused')
}

describe('buildArtwork', () => {
  test('copies the drawing with ids that are its own, and counts the children of each', () => {
    const art = buildArtwork(
      svg(
        `<defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>
         <g id="a"><path d="M0 0" fill="url(#g)" style="fill:url('#g');stroke:red;junk:1;cursor:x"/><use href="#a"/><text>hi<tspan>there</tspan></text></g>`,
      ),
      'p-',
    )
    expect(art.svg.querySelector('#p-a')).toBeTruthy()
    expect(art.ids.get('a')).toBe(3)
    expect(art.elements.get('g')!.id).toBe('p-g')
    const path = art.svg.querySelector('path')!
    expect(path.getAttribute('fill')).toBe('url(#p-g)')
    expect(path.getAttribute('style')).toBe('fill:url(#p-g);stroke:red')
    expect(art.svg.querySelector('use')!.getAttribute('href')).toBe('#p-a')
    expect(art.svg.querySelector('text')!.textContent).toBe('hithere')
  })

  test('drops what is in another namespace, and attributes that are not on the list', () => {
    const art = buildArtwork(
      `<svg ${NS} xmlns:i="urn:i" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1" i:x="1" data-x="2"><i:meta xmlns:i="urn:i"><i:a/></i:meta><g xlink:href="http://x"/></svg>`,
      'p-',
    )
    expect(art.svg.getAttributeNames()).toEqual(['viewBox'])
    expect(art.svg.children).toHaveLength(1)
    expect(art.svg.querySelector('g')!.getAttributeNames()).toEqual([])
  })

  test('drops a style that has nothing of the allowed', () => {
    const art = buildArtwork(svg('<g style="cursor:pointer"/>'), 'p-')
    expect(art.svg.querySelector('g')!.hasAttribute('style')).toBe(false)
  })

  test('refuses what runs, leaves the file or is not drawing', () => {
    refused(svg('<script/>'), '<script> is not an allowed element')
    refused(svg('<g onclick="x()"/>'), 'event attribute onclick')
    refused(svg('<use href="http://x/y.svg#a"/>'), 'leaves the file')
    refused(svg('<g fill="url(http://x)"/>'), 'a url() leaves the file')
    refused(svg('<g fill="javascript:alert(1)"/>'), 'runs or imports code')
    refused(svg('<g style="fill:red;x:expression(1)"/>'), 'runs or imports code')
    refused(svg('<g style="fill:\\72ed"/>'), 'CSS escape')
    refused(svg('<g id="a"/><g id="a"/>'), 'used twice')
    refused('<svg><g></svg>', 'not well formed XML')
    refused('<html xmlns="http://www.w3.org/1999/xhtml"></html>', 'root is not an svg')
    refused(svg('<g/>'.repeat(5001)), 'more than 5000 elements')
    refused(`<!-- ${'x'.repeat(512 * 1024)} -->`, 'the limit is')
  })
})

describe('readSkin', () => {
  test('reads the artwork and the controls, in the order of their names', () => {
    const skin = readSkin(TTL(`${KNOB}|${READOUT}`), 'https://example.org/skin.ttl')
    expect(skin.base).toBe('https://example.org/skin.ttl')
    expect(skin.artwork).toEqual({
      location: 'https://example.org/art.svg',
      integrity: 'sha384-abc',
    })
    expect(skin.controls.map((c) => c.kind)).toEqual(['rotary', 'readout'])
    expect(skin.controls[0]).toMatchObject({
      boundSymbol: 'gain',
      element: 'knob',
      pivotElement: 'face',
      hitElement: 'hit',
      angleMin: -135,
      angleMax: 135,
      trackElement: null,
    })
  })

  test('has a control with no class, as null', () => {
    const skin = readSkin(
      TTL('jig:boundSymbol "gain" ; jig:element "knob"'),
      'https://example.org/skin.ttl',
    )
    expect(skin.controls[0]).toMatchObject({ kind: null })
  })

  test('refuses a skin that names no artwork', () => {
    expect(() =>
      readSkin(
        '@base <https://example.org/s.ttl> .\n@prefix jig: <http://purl.org/stuff/jigdaw/> .\n<> jig:control <#a> .',
        'https://example.org/s.ttl',
      ),
    ).toThrow(SkinError)
  })
})

const selectorOf = (symbol: string, el: string) =>
  readSkin(
    TTL(`a jig:SelectorControl ; jig:boundSymbol "${symbol}" ; jig:element "${el}"`),
    'https://example.org/skin.ttl',
  )

describe('checkSkin', () => {
  const art = buildArtwork(ART, 'p-')
  const check = (...controls: string[]) =>
    checkSkin(readSkin(TTL(controls.join('|')), 'https://example.org/skin.ttl'), art, ports)
  const reasons = (...controls: string[]) => check(...controls).omitted.map((o) => o.reason)

  test('keeps the controls that can be drawn', () => {
    const { keep, omitted } = check(KNOB, FADER, TOGGLE, SELECTOR, READOUT)
    expect(omitted).toEqual([])
    expect(keep).toHaveLength(5)
  })

  test('leaves out, with the reason, a control that nobody could use', () => {
    expect(reasons('jig:boundSymbol "gain" ; jig:element "knob"')).toEqual([
      'it has no control class',
    ])
    expect(reasons(KNOB.replace('"gain"', '"nope"'))).toEqual([
      'the plugin declares no port "nope"',
    ])
    expect(reasons(KNOB, KNOB)).toEqual(['port "gain" is already bound by an earlier control'])
    expect(reasons(KNOB.replace('"knob"', '"missing"'))).toEqual([
      'the artwork has no element for jig:element "missing"',
    ])
    expect(reasons(KNOB.replace('; jig:element "knob"', ''))).toEqual([
      'the artwork has no element for jig:element (none given)',
    ])
    expect(reasons(TOGGLE.replace('"tog"', '"sel"'))).toEqual([
      'a toggle needs 2 child groups and "sel" has 3',
    ])
    expect(reasons(SELECTOR.replace('"sel"', '"tog"'))).toEqual([
      'a selector for "mode" needs 3 child groups and "tog" has 2',
    ])
  })

  test('has a selector for a port with a whole number of steps, and not for one without', () => {
    const steps = port('steps', { type: 'int', min: 0, max: 1 })
    const odd = port('odd', { min: 0, max: 0.5 })
    const art2 = buildArtwork(svg('<g id="two"><g/><g/></g><g id="x"><g/></g>'), 'p-')
    expect(checkSkin(selectorOf('steps', 'two'), art2, [steps]).keep).toHaveLength(1)
    expect(checkSkin(selectorOf('odd', 'x'), art2, [odd]).omitted[0]!.reason).toContain(
      'no whole number of steps',
    )
  })

  test('counts a toggle as two steps', () => {
    expect(check(TOGGLE).keep).toHaveLength(1)
  })

  test('lets a readout share a port with the control that sets it', () => {
    expect(check(KNOB, READOUT).omitted).toEqual([])
  })
})

describe('fractionOf and isLog', () => {
  test('place a value in its range, held to it', () => {
    expect(fractionOf(gain, -9)).toBe(0.5)
    expect(fractionOf(gain, 100)).toBe(1)
    expect(fractionOf(port('flat', { min: 1, max: 1 }), 1)).toBe(0)
  })
  test('go by ratios for a logarithmic port that is above zero', () => {
    expect(isLog(cutoff)).toBe(true)
    expect(fractionOf(cutoff, 632.455532)).toBeCloseTo(0.5, 3)
    expect(isLog(port('z', { min: 0, properties: [`${PROPS}logarithmic`] }))).toBe(false)
  })
})

function pointer(type: string, init: PointerEventInit) {
  return new PointerEvent(type, { pointerId: 1, button: 0, bubbles: true, ...init })
}
const holdable = (el: HTMLElement) => {
  el.setPointerCapture = () => {}
}

const names = (made: SvgSkinPanel) =>
  insideAll(made.element, 'input').map((i) => i.getAttribute('aria-label'))

describe('createSvgSkinPanel', () => {
  let panel: SvgSkinPanel | undefined
  afterEach(() => panel?.element.remove())
  const open = (
    controls: string[],
    onChange: (s: string, v: number) => void = () => {},
    artwork = ART,
    help?: (p: any) => void,
  ) => {
    const skin = readSkin(TTL(controls.join('|')), 'https://example.org/skin.ttl')
    panel = createSvgSkinPanel(skin, artwork, ports, onChange, 's', help)
    document.body.append(panel.element)
    panel.fit()
    return panel
  }

  test('says which ports it draws, and what it left out', () => {
    const made = open([KNOB, READOUT, FADER.replace('"cutoff"', '"nope"')])
    expect([...made.bound]).toEqual(['gain'])
    expect(made.warnings).toEqual([expect.stringContaining('the plugin declares no port "nope"')])
  })

  test('refuses a drawing with no viewBox, or one that is empty', () => {
    const skin = readSkin(TTL(KNOB), 'https://example.org/skin.ttl')
    for (const attrs of ['', 'viewBox="0 0 0 0"', 'viewBox="a b c d"'])
      expect(() =>
        createSvgSkinPanel(skin, svg('<g id="knob"/>', attrs), ports, () => {}, 's'),
      ).toThrow(SkinError)
  })

  test('is as wide as the drawing is, at most', () => {
    const made = open([KNOB])
    expect(inside(made.element, '.skin').style.maxWidth).toBe('200px')
  })

  test('places the area that is pressed over the element that it is for', () => {
    const made = open([KNOB])
    const hit = inside(made.element, '.skin-hit')
    expect(hit.style.left).toBe('15%')
    expect(hit.style.top).toBe('30%')
    expect(hit.style.width).toBe('20%')
    expect(inside(made.element, 'input').getAttribute('aria-label')).toBe('Gain')
    expect(inside(made.element, 'input').id).toBe('s-skin-gain')
  })

  test('turns a rotary control, and reads its value for a screen reader', () => {
    const made = open([KNOB])
    made.update('gain', 6)
    expect(inside(made.element, '#s-knob').getAttribute('transform')).toMatch(
      /^translate\(0 0\) rotate\(135 30 30\)$/,
    )
    expect(inside(made.element, 'input').getAttribute('aria-valuetext')).toBe('6 decibels')
    expect(inside<HTMLInputElement>(made.element, 'input').value).toBe('6')
    made.update('gain', -24)
    expect(inside(made.element, '#s-knob').getAttribute('transform')).toContain('rotate(-135')
  })

  test('is turned by dragging, and tells the value', () => {
    const changes: [string, number][] = []
    const made = open([KNOB], (s, v) => changes.push([s, v]))
    const hit = inside(made.element, '.skin-hit')
    holdable(hit)
    hit.dispatchEvent(pointer('pointerdown', { clientY: 100 }))
    hit.dispatchEvent(pointer('pointermove', { clientY: 20 }))
    expect(changes.at(-1)![1]).toBeGreaterThan(-9)
    hit.dispatchEvent(pointer('pointermove', { clientY: 20, shiftKey: true }))
    hit.dispatchEvent(pointer('pointermove', { clientY: 20, pointerId: 9 }))
    hit.dispatchEvent(pointer('pointerup', {}))
    const count = changes.length
    hit.dispatchEvent(pointer('pointermove', { clientY: 0 }))
    expect(changes).toHaveLength(count)
    // not by the other buttons
    hit.dispatchEvent(pointer('pointerdown', { button: 2, clientY: 100 }))
    hit.dispatchEvent(pointer('pointermove', { clientY: 0 }))
    expect(changes).toHaveLength(count)
  })

  test('tells the range input when it is moved by the keys', () => {
    const changes: [string, number][] = []
    const made = open([KNOB], (s, v) => changes.push([s, v]))
    const input = inside<HTMLInputElement>(made.element, 'input')
    expect(input.step).toBe(String(30 / 200))
    input.value = '-3'
    input.dispatchEvent(new Event('input'))
    expect(changes).toEqual([['gain', -3]])
  })

  test('slides a linear control along its track, and sets it where the track is pressed', () => {
    const changes: [string, number][] = []
    const made = open([FADER], (s, v) => changes.push([s, v]))
    expect(inside<HTMLInputElement>(made.element, 'input').step).toBe('any')
    made.update('cutoff', 20000)
    expect(inside(made.element, '#s-cap').getAttribute('transform')).toBe('translate(80 0)')
    made.update('cutoff', 20)
    expect(inside(made.element, '#s-cap').getAttribute('transform')).toBe('translate(0 0)')

    const hit = inside(made.element, '.skin-hit')
    holdable(hit)
    const track = inside(made.element, '#s-track').getBoundingClientRect()
    hit.dispatchEvent(
      pointer('pointerdown', { clientX: track.left + track.width / 2, clientY: track.top }),
    )
    expect(changes.at(-1)![1]).toBeCloseTo(632.46, 0)
    hit.dispatchEvent(pointer('pointermove', { clientX: track.right + 50, clientY: track.top }))
    expect(changes.at(-1)![1]).toBeCloseTo(20000, 0)
    hit.dispatchEvent(pointer('pointerup', {}))
    const count = changes.length
    hit.dispatchEvent(pointer('pointermove', { clientX: track.left, clientY: track.top }))
    expect(changes).toHaveLength(count)
    hit.dispatchEvent(pointer('pointerdown', { button: 1 }))
    expect(changes).toHaveLength(count)
    hit.dispatchEvent(pointer('pointerdown', { clientX: track.left, clientY: track.top }))
    hit.dispatchEvent(pointer('pointercancel', {}))
  })

  test('slides a vertical track upward', () => {
    const art = ART.replace(
      '<rect id="track" x="100" y="10" width="80" height="10"/>',
      '<rect id="track" x="100" y="10" width="10" height="80"/>',
    )
    const changes: [string, number][] = []
    const made = open([FADER.replace('"cutoff"', '"gain"')], (s, v) => changes.push([s, v]), art)
    made.update('gain', 6)
    expect(inside(made.element, '#s-cap').getAttribute('transform')).toBe('translate(0 -80)')
    expect(inside(made.element, 'input').getAttribute('aria-orientation')).toBe('vertical')
    const hit = inside(made.element, '.skin-hit')
    holdable(hit)
    const track = inside(made.element, '#s-track').getBoundingClientRect()
    hit.dispatchEvent(pointer('pointerdown', { clientX: track.left, clientY: track.bottom }))
    expect(changes.at(-1)).toEqual(['gain', -24])
    hit.dispatchEvent(pointer('pointerup', {}))
  })

  test('shows a toggle by one of its two groups, and flips it when it is pressed', () => {
    const changes: [string, number][] = []
    const made = open([TOGGLE], (s, v) => changes.push([s, v]))
    const [off, on] = [inside(made.element, '#s-off'), inside(made.element, '#s-on')]
    made.update('bypass', 0)
    expect([off.getAttribute('display'), on.getAttribute('display')]).toEqual(['inline', 'none'])
    made.update('bypass', 1)
    expect([off.getAttribute('display'), on.getAttribute('display')]).toEqual(['none', 'inline'])
    const input = inside<HTMLInputElement>(made.element, 'input')
    expect(input.checked).toBe(true)
    expect(input.getAttribute('aria-checked')).toBe('true')
    expect(input.getAttribute('role')).toBe('switch')
    inside(made.element, '.skin-hit').click()
    expect(changes).toEqual([['bypass', 0]])
    inside(made.element, '.skin-hit').click()
    expect(changes.at(-1)).toEqual(['bypass', 1])
    // a press that lands on the input is its own
    input.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(changes.length).toBeGreaterThanOrEqual(2)
  })

  test('shows a selector by one of its groups, and steps to the next, round to the first', () => {
    const changes: [string, number][] = []
    const made = open([SELECTOR], (s, v) => changes.push([s, v]))
    const groups = insideAll(made.element, '#s-sel > g')
    made.update('mode', 1)
    expect(groups.map((g) => g.getAttribute('display'))).toEqual(['none', 'inline', 'none'])
    expect(inside(made.element, 'input').getAttribute('aria-valuetext')).toBe('Mid')
    const hit = inside(made.element, '.skin-hit')
    hit.click()
    hit.click()
    expect(changes).toEqual([
      ['mode', 2],
      ['mode', 0],
    ])
    // a value that is no step is the first
    made.update('mode', 7)
    expect(groups[0]!.getAttribute('display')).toBe('inline')
    const input = inside<HTMLInputElement>(made.element, 'input')
    input.value = '1'
    input.dispatchEvent(new Event('input'))
    expect(changes.at(-1)).toEqual(['mode', 1])
    input.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  test('steps a selector by the whole numbers of a port with no named values', () => {
    const steps = port('steps', { type: 'int', min: 2, max: 4 })
    const art = buildArtwork(svg('<g id="sel"><g/><g/><g/></g>'), 'p-')
    const changes: [string, number][] = []
    const skin = readSkin(
      TTL('a jig:SelectorControl ; jig:boundSymbol "steps" ; jig:element "sel"'),
      'https://example.org/skin.ttl',
    )
    panel = createSvgSkinPanel(
      skin,
      svg('<g id="sel"><g/><g/><g/></g>'),
      [steps],
      (s, v) => changes.push([s, v]),
      's',
    )
    document.body.append(panel.element)
    panel.fit()
    panel.update('steps', 3)
    expect(inside(panel.element, 'input').getAttribute('aria-valuetext')).toBe('3')
    inside(panel.element, '.skin-hit').click()
    expect(changes).toEqual([['steps', 4]])
    expect(art.ids.get('sel')).toBe(3)
  })

  test('writes the value into a readout, which the screen reader is spared', () => {
    const made = open([READOUT])
    made.update('gain', -3)
    expect(inside(made.element, '#s-read').textContent).toBe('-3 dB')
    expect(inside(made.element, '#s-read').getAttribute('aria-hidden')).toBe('true')
    expect(made.bound.size).toBe(0)
  })

  test('tells the description of a port while the pointer or the focus is on a control', () => {
    const seen: unknown[] = []
    const made = open(
      [KNOB],
      () => {},
      ART,
      (p) => seen.push(p),
    )
    const hit = inside(made.element, '.skin-hit')
    const input = inside(made.element, 'input')
    hit.dispatchEvent(new Event('pointerenter'))
    hit.dispatchEvent(new Event('pointerleave'))
    input.dispatchEvent(new Event('focus'))
    hit.dispatchEvent(new Event('pointerleave'))
    input.dispatchEvent(new Event('blur'))
    expect(seen).toEqual([gain, null, gain, gain, null])
  })

  test('puts the controls in the order that the picture reads, for Tab', () => {
    // the knob is higher than the fader, though the fader was made first
    expect(names(open([FADER, KNOB]))).toEqual(['Gain', 'Cutoff'])
    panel!.element.remove()
    // in a row, from the left; a row is as high as a pixel or two
    const row = svg(`<g id="knob"><circle id="face" cx="150" cy="30" r="10"/></g>
      <g id="fader"><rect id="cap" x="20" y="25" width="10" height="10"/></g>
      <rect id="track" x="100" y="10" width="80" height="10"/>`)
    expect(names(open([KNOB.replace('; jig:hitElement "hit"', ''), FADER], () => {}, row))).toEqual(
      ['Cutoff', 'Gain'],
    )
  })
})
