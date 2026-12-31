import { describe, expect, test, vi } from 'vite-plus/test'
import { PANEL_WIDTH, createPanel, guiBox, markPart } from '../src/jig-panel.ts'
import { DARK } from '../src/jig-theme.ts'
import { wamGui, wamPanel, wamPorts, type WamPanelParam } from '../src/wam-panel.ts'
import { LV2, U, bypass, cutoff, gain, inside, insideAll, mode, port } from './fixtures.ts'

/** A drag needs a pointer that the page holds, which a made-up one is not. */
function pointer(type: string, init: PointerEventInit & { y?: number }) {
  return new PointerEvent(type, {
    pointerId: 1,
    button: 0,
    bubbles: true,
    ...init,
    clientY: init.y,
  })
}
const holdable = (el: HTMLElement) => {
  el.setPointerCapture = () => {}
}

describe('createPanel', () => {
  const ports = [gain, bypass, mode, cutoff]

  test('draws a control for each port, of the kind that its shape says', () => {
    const panel = createPanel(ports, () => {}, 's')
    expect(panel.bound).toEqual(new Set(['gain', 'bypass', 'mode', 'cutoff']))
    const cells = insideAll(panel.element, '.control')
    expect(cells.map((c) => c.className)).toEqual([
      'control control-dial',
      'control control-switch',
      'control control-selector',
      'control control-dial',
    ])
    expect(insideAll(panel.element, 'label').map((l) => l.textContent)).toEqual([
      'Gain',
      'Bypass',
      'Mode',
      'Cutoff',
    ])
    expect(inside(panel.element, 'label').getAttribute('for')).toBe('s-gain')
    expect(inside(panel.element, '#s-gain').tagName).toBe('INPUT')
  })

  test('starts every control at the default of its port', () => {
    const panel = createPanel(ports, () => {}, 's')
    expect(inside<HTMLInputElement>(panel.element, '#s-gain').value).toBe('0')
    expect(inside<HTMLInputElement>(panel.element, '#s-bypass').checked).toBe(false)
    expect(inside<HTMLSelectElement>(panel.element, '#s-mode').value).toBe('0')
    expect(insideAll(panel.element, '.value').map((v) => v.textContent)).toEqual([
      '0 dB',
      '0.00',
      '',
      '1000 Hz',
    ])
  })

  test('tells what the person does', () => {
    const changes: [string, number][] = []
    const panel = createPanel(ports, (s, v) => changes.push([s, v]), 's')
    const range = inside<HTMLInputElement>(panel.element, '#s-gain')
    range.value = '-6'
    range.dispatchEvent(new Event('input'))
    const box = inside<HTMLInputElement>(panel.element, '#s-bypass')
    box.checked = true
    box.dispatchEvent(new Event('change'))
    box.checked = false
    box.dispatchEvent(new Event('change'))
    const select = inside<HTMLSelectElement>(panel.element, '#s-mode')
    select.value = '1'
    select.dispatchEvent(new Event('change'))
    expect(changes).toEqual([
      ['gain', -6],
      ['bypass', 1],
      ['bypass', 0],
      ['mode', 1],
    ])
  })

  test('shows what is applied, and spells the value for a screen reader', () => {
    const panel = createPanel(ports, () => {}, 's')
    panel.update('gain', -12)
    panel.update('bypass', 1)
    panel.update('mode', 2)
    panel.update('nothing', 1)
    const range = inside<HTMLInputElement>(panel.element, '#s-gain')
    expect(range.value).toBe('-12')
    expect(range.getAttribute('aria-valuetext')).toBe('-12 decibels')
    expect(insideAll(panel.element, '.value')[0]!.textContent).toBe('-12 dB')
    expect(inside<HTMLInputElement>(panel.element, '#s-bypass').checked).toBe(true)
    expect(inside<HTMLSelectElement>(panel.element, '#s-mode').value).toBe('2')
    // the hand turns, and the arc is drawn from the start up to it
    expect(inside(panel.element, 'line').getAttribute('transform')).toMatch(/^rotate\(/)
    expect(inside(panel.element, '.dial path:nth-of-type(2)').getAttribute('d')).toMatch(/^M /)
    panel.update('gain', -24)
    expect(inside(panel.element, '.dial path:nth-of-type(2)').getAttribute('d')).toBe('')
  })

  test('draws a long arc for a value past the middle', () => {
    const panel = createPanel([gain], () => {}, 's')
    panel.update('gain', 6)
    expect(inside(panel.element, '.dial path:nth-of-type(2)').getAttribute('d')).toMatch(/ 0 1 1 /)
  })

  test('steps a range by whole numbers for an integer, by a ratio for a log port, and by a part for the rest', () => {
    const steps = port('n', { type: 'int', min: 0, max: 10 })
    const panel = createPanel([steps, cutoff, gain], () => {}, 's')
    expect(inside<HTMLInputElement>(panel.element, '#s-n').step).toBe('1')
    expect(inside<HTMLInputElement>(panel.element, '#s-cutoff').step).toBe('any')
    expect(inside<HTMLInputElement>(panel.element, '#s-gain').step).toBe('0.15')
  })

  test('is turned by dragging: up is more, and Shift is fine', () => {
    const changes: [string, number][] = []
    const panel = createPanel([gain], (s, v) => changes.push([s, v]), 's')
    document.body.append(panel.element)
    const dial = inside(panel.element, '.dial')
    holdable(dial)
    dial.dispatchEvent(pointer('pointerdown', { y: 200 }))
    dial.dispatchEvent(pointer('pointermove', { y: 100 }))
    const coarse = changes.at(-1)![1]
    expect(coarse).toBeGreaterThan(0)
    dial.dispatchEvent(pointer('pointermove', { y: 100, shiftKey: true }))
    dial.dispatchEvent(pointer('pointermove', { y: 100, pointerId: 2 }))
    dial.dispatchEvent(pointer('pointerup', {}))
    // a move after the end changes nothing
    const count = changes.length
    dial.dispatchEvent(pointer('pointermove', { y: 0 }))
    expect(changes).toHaveLength(count)
    panel.element.remove()
  })

  test('is not dragged by another button, and stays in its range', () => {
    const changes: [string, number][] = []
    const panel = createPanel([gain], (s, v) => changes.push([s, v]), 's')
    const dial = inside(panel.element, '.dial')
    holdable(dial)
    dial.dispatchEvent(pointer('pointerdown', { y: 200, button: 2 }))
    dial.dispatchEvent(pointer('pointermove', { y: 100 }))
    expect(changes).toEqual([])
    dial.dispatchEvent(pointer('pointerdown', { y: 200 }))
    dial.dispatchEvent(pointer('pointermove', { y: -5000 }))
    expect(changes.at(-1)).toEqual(['gain', 6])
    dial.dispatchEvent(pointer('pointercancel', {}))
  })

  test('drags a port that is felt by ratios along a logarithm', () => {
    const changes: [string, number][] = []
    const panel = createPanel([cutoff], (s, v) => changes.push([s, v]), 's')
    const dial = inside(panel.element, '.dial')
    holdable(dial)
    dial.dispatchEvent(pointer('pointerdown', { y: 200 }))
    dial.dispatchEvent(pointer('pointermove', { y: 40 }))
    // a whole run of the dial is the travel of 160 pixels: the top of the range, which is held to
    const [, hz] = changes.at(-1)!
    expect(hz).toBeCloseTo(20000, 0)
  })

  test('tells the description of a port while the pointer or the focus is on it', () => {
    const help = vi.fn()
    const panel = createPanel([gain], () => {}, 's', help)
    const cell = inside(panel.element, '.control')
    const input = inside(panel.element, 'input')
    cell.dispatchEvent(new Event('pointerenter'))
    expect(help).toHaveBeenLastCalledWith(gain)
    cell.dispatchEvent(new Event('pointerleave'))
    expect(help).toHaveBeenLastCalledWith(null)
    input.dispatchEvent(new Event('focus'))
    cell.dispatchEvent(new Event('pointerleave'))
    expect(help).toHaveBeenLastCalledWith(gain)
    input.dispatchEvent(new Event('blur'))
    expect(help).toHaveBeenLastCalledWith(null)
  })

  test('takes the colours of the theme', () => {
    const panel = createPanel([gain], () => {}, 's', undefined, { ...DARK, accent: '#123456' })
    expect(inside(panel.element, '.dial path:nth-of-type(2)').getAttribute('stroke')).toBe(
      '#123456',
    )
    expect(panel.element.shadowRoot!.querySelector('style')!.textContent).toContain('#123456')
  })
})

test('guiBox stacks the parts at the width of a panel', () => {
  const a = document.createElement('div')
  const b = document.createElement('div')
  const box = guiBox('dark', [a, b])
  expect([...box.children]).toEqual([a, b])
  expect(box.style.width).toBe(PANEL_WIDTH)
  expect(box.style.colorScheme).toBe('dark')
  expect(guiBox('light', [], 'max-content').style.width).toBe('max-content')
})

test('markPart names the parts of a window', () => {
  const a = document.createElement('div')
  const b = document.createElement('div')
  markPart('params', 'Params', a, b)
  expect([a.dataset.part, b.dataset.label]).toEqual(['params', 'Params'])
})

describe('the panel of a module', () => {
  const params: Record<string, WamPanelParam> = {
    level: { label: 'Level', min: 0, max: 1, default: 0.5, type: 'float', units: 'dB' },
    on: { min: 0, max: 1, default: 1, type: 'boolean' },
    shape: { min: 0, max: 2, default: 1, type: 'choice', choices: ['sine', 'saw', 'square'] },
    steps: { min: 1, max: 8, default: 4, type: 'int', units: 'furlong' },
  }

  test('makes ports of the parameters, in the order that the module listed them', () => {
    const ports = wamPorts(params)
    expect(ports.map((p) => [p.symbol, p.name, p.index])).toEqual([
      ['level', 'Level', 0],
      ['on', 'on', 1],
      ['shape', 'shape', 2],
      ['steps', 'steps', 3],
    ])
    expect(ports[0]).toMatchObject({ units: 'dB', unitIri: `${U}db`, properties: [] })
    expect(ports[1]!.properties).toEqual([`${LV2}toggled`])
    expect(ports[2]).toMatchObject({
      choices: ['sine', 'saw', 'square'],
      properties: [`${LV2}enumeration`],
      scalePoints: [
        { label: 'sine', value: 0 },
        { label: 'saw', value: 1 },
        { label: 'square', value: 2 },
      ],
    })
    // a unit that is not known has no IRI
    expect(ports[3]).toMatchObject({ units: 'furlong' })
    expect(ports[3]!.unitIri).toBeUndefined()
  })

  test('is a panel that sets the parameter by its name', () => {
    const set = vi.fn()
    const panel = wamPanel(params, set, 'w', DARK)
    const select = inside<HTMLSelectElement>(panel.element, '#w-shape')
    select.value = '2'
    select.dispatchEvent(new Event('change'))
    expect(set).toHaveBeenCalledWith('shape', 2)
    panel.update('level', 0.9)
    expect(inside<HTMLInputElement>(panel.element, '#w-level').value).toBe('0.9')
  })

  test('is a window with the panel alone, and the GUI of the module alone', () => {
    const only = wamGui(params, () => {}, 'w')!
    expect(only.element.children).toHaveLength(1)
    expect(only.element.dataset.exclusive).toBeUndefined()
    expect((only.element.firstElementChild as HTMLElement).dataset.part).toBe('params')
    only.update('level', 0.2)

    const own = document.createElement('canvas')
    const gui = wamGui({}, () => {}, 'w', own)!
    expect([...gui.element.children]).toEqual([own])
    expect(own.dataset).toMatchObject({ part: 'editor', label: 'GUI' })
    // it has no panel to tell: nothing happens
    expect(() => gui.update('level', 1)).not.toThrow()
  })

  test('shows the two one at a time when there are both', () => {
    const own = document.createElement('div')
    const both = wamGui(params, () => {}, 'w', own)!
    expect(both.element.children).toHaveLength(2)
    expect(both.element.dataset.exclusive).toBe('true')
  })

  test('is no window when there is nothing to show', () => {
    expect(wamGui({}, () => {}, 'w')).toBeUndefined()
  })
})
