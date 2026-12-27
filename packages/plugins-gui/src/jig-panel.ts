// The controls that the host makes of the ports of a plugin that has no skin for them: one panel of HTML, in the order of the ports,
// a list for a port with named values, a box for one with two, and a knob for the rest. A knob is a small drawing (`<svg>`) over a
// native range input, which has the keys, the focus and what a screen reader says. Nothing here is parsed from a plugin.
import type { JigPort } from '@wada-wada/plugins'
import type { SkinPanel } from './jig-skin-html.ts'
import { attachDrag, fractionOf, isLog } from './jig-skin-svg.ts'
import { DARK, type JigTheme } from './jig-theme.ts'
import { formatValue, spokenValue, widgetOf } from './jig-text.ts'

const SVG = 'http://www.w3.org/2000/svg'
/** The height of what a port is set with, the same for all, so that a name is as far from a list as from a knob. */
const WIDGET = 48
const R = 18
const SWEEP = 135

const svg = (name: string, attributes: Record<string, string>) => {
  const element = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}
const at = (angle: number) =>
  `${(24 + R * Math.sin((angle * Math.PI) / 180)).toFixed(2)} ${(24 - R * Math.cos((angle * Math.PI) / 180)).toFixed(2)}`

function sheet(theme: JigTheme) {
  return `
    :host{display:block;contain:layout paint style;isolation:isolate;font-family:var(--font,system-ui,sans-serif);font-size:12px;color:${theme.fg};color-scheme:${theme.scheme};accent-color:${theme.accent}}
    .controls{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:18px 0}
    .control{display:flex;flex-direction:column;align-items:center;gap:6px;padding:0 6px;min-width:0;grid-column:span 1}
    .control-selector{grid-column:span 2}
    label{color:${theme.dim};text-align:center}
    .widget{height:${WIDGET}px;width:100%;display:flex;align-items:center;justify-content:center;position:relative}
    select{width:100%;min-width:0;height:44px;box-sizing:border-box;font:inherit;font-size:max(16px,1em);color:${theme.fg};color-scheme:${theme.scheme};background-color:${theme.well};border:1px solid ${theme.grid};border-radius:6px;appearance:none;-webkit-appearance:none;padding:0 34px 0 12px;background-image:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'><path d='M1 1.5l5 5 5-5' fill='none' stroke='${theme.dim}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>`)}");background-repeat:no-repeat;background-position:right 12px center}
    select option{background:${theme.well};color:${theme.fg}}
    input[type=checkbox]{width:44px;height:44px;margin:0;color-scheme:${theme.scheme}}
    .dial{width:${WIDGET}px;height:${WIDGET}px;position:relative;cursor:ns-resize;touch-action:none}
    .dial svg{display:block;width:100%;height:100%}
    .dial input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none}
    .value{min-height:1.4em}
    select:focus-visible,input[type=checkbox]:focus-visible,.dial:focus-within{outline:1px dashed var(--text-dim,#8c8c8c);outline-offset:-1px}
  `
}

/**
 * The window of a module: what it is made of, one under the other, as wide as a panel of seven controls is. A part is what
 * `data-part` says it is, and the window shows the parts as it is told.
 */
export const PANEL_WIDTH = '560px'
export function guiBox(scheme: string, parts: HTMLElement[], width = PANEL_WIDTH) {
  const box = document.createElement('div')
  box.style.cssText = `display:flex;flex-direction:column;width:${width};max-width:100%;color-scheme:${scheme}`
  box.append(...parts)
  return box
}

/** Says that an element is a part of the window of a module, with the name that its button has. */
export function markPart(id: string, label: string, ...elements: HTMLElement[]) {
  for (const element of elements) {
    element.dataset.part = id
    element.dataset.label = label
  }
}

export function createPanel(
  ports: JigPort[],
  onChange: (symbol: string, value: number) => void,
  scope: string,
  /** Where the description of a port is shown. */
  help?: (port: JigPort | null) => void,
  theme: JigTheme = DARK,
): SkinPanel {
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = sheet(theme)
  const controls = document.createElement('div')
  controls.className = 'controls'
  shadow.append(style, controls)

  const setters = new Map<string, (value: number) => void>()
  for (const port of ports) {
    const kind = widgetOf(port)
    const id = `${scope}-${port.symbol}`
    const cell = document.createElement('div')
    cell.className = `control control-${kind === 'dial' ? 'dial' : kind}`
    const label = document.createElement('label')
    label.htmlFor = id
    label.textContent = port.name
    const widget = document.createElement('div')
    widget.className = 'widget'
    const value = document.createElement('output')
    value.className = 'value'
    value.htmlFor = id
    let focus: HTMLElement
    let set: (v: number) => void

    if (kind === 'selector') {
      const select = document.createElement('select')
      select.id = id
      for (const point of port.scalePoints) {
        const option = document.createElement('option')
        option.value = String(point.value)
        option.textContent = point.label
        select.append(option)
      }
      select.addEventListener('change', () => onChange(port.symbol, Number(select.value)))
      widget.append(select)
      focus = select
      // what the list shows is not written again under it
      set = (v) => (select.value = String(v))
    } else if (kind === 'switch') {
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.id = id
      box.addEventListener('change', () => onChange(port.symbol, box.checked ? port.max : port.min))
      widget.append(box)
      focus = box
      set = (v) => {
        box.checked = v >= (port.min + port.max) / 2
        value.textContent = formatValue(port, box.checked ? port.max : port.min)
      }
    } else {
      const dial = document.createElement('div')
      dial.className = 'dial'
      const face = svg('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true', focusable: 'false' })
      const track = svg('path', {
        d: `M ${at(-SWEEP)} A ${R} ${R} 0 1 1 ${at(SWEEP)}`,
        fill: 'none',
        stroke: theme.grid,
        'stroke-width': '4',
        'stroke-linecap': 'round',
      })
      const arc = svg('path', {
        fill: 'none',
        stroke: theme.accent,
        'stroke-width': '4',
        'stroke-linecap': 'round',
      })
      const hand = svg('line', {
        x1: '24',
        y1: '17',
        x2: '24',
        y2: String(24 - R + 2),
        stroke: theme.fg,
        'stroke-width': '3',
        'stroke-linecap': 'round',
      })
      face.append(track, arc, hand)
      const input = document.createElement('input')
      input.type = 'range'
      input.id = id
      input.min = String(port.min)
      input.max = String(port.max)
      // a range that is felt by ratios has no step: a 200th of 1 to 4000 is 20 at the bottom
      input.step =
        port.type !== 'float' ? '1' : isLog(port) ? 'any' : String((port.max - port.min) / 200)
      input.addEventListener('input', () => onChange(port.symbol, Number(input.value)))
      dial.append(face, input)
      attachDrag(dial, input, port)
      widget.append(dial)
      focus = input
      set = (v) => {
        const angle = -SWEEP + 2 * SWEEP * fractionOf(port, v)
        hand.setAttribute('transform', `rotate(${angle.toFixed(2)} 24 24)`)
        arc.setAttribute(
          'd',
          angle > -SWEEP + 0.5
            ? `M ${at(-SWEEP)} A ${R} ${R} 0 ${angle + SWEEP > 180 ? 1 : 0} 1 ${at(angle)}`
            : '',
        )
        input.value = String(v)
        input.setAttribute('aria-valuetext', spokenValue(port, v))
        value.textContent = formatValue(port, v)
      }
    }
    if (help) {
      let held = false
      cell.addEventListener('pointerenter', () => help(port))
      cell.addEventListener('pointerleave', () => help(held ? port : null))
      focus.addEventListener('focus', () => help(((held = true), port)))
      focus.addEventListener('blur', () => help(((held = false), null)))
    }
    set(port.default)
    setters.set(port.symbol, set)
    cell.append(label, widget, value)
    controls.append(cell)
  }

  return {
    element: host,
    bound: new Set(ports.map((p) => p.symbol)),
    warnings: [],
    update: (symbol, v) => setters.get(symbol)?.(v),
  }
}
