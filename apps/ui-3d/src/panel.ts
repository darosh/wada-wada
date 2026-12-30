// The panel at the side of the view: tilt of the camera on its upper half, floors on its
// lower one. It only reports what was chosen; the view moves the camera.
import { PANEL, TILT } from './config.ts'
import type { Theme } from './theme.ts'

export interface Panel {
  setTheme(theme: Theme): void
  /** The tilt now, in degrees. */
  tilt(now: number): void
  /** The floors that are shown from the highest down, those that are not seen, and those with nodes. */
  floors(shown: readonly number[], hidden: ReadonlySet<number>, occupied: ReadonlySet<number>): void
  /** Where the camera is between the floors, as a number of floors. */
  height(floor: number): void
  /** The panel is at the edge of the screen, not of the view: for a view that is only a part of it. */
  pin(on: boolean): void
  /** The rest of the hud is out of sight. */
  fade(faded: boolean): void
  /** The floor of the node that the pointer is over: a dot on its button, when there is more than one. */
  hover(floor: number | undefined): void
  destroy(): void
}

const NS = 'http://www.w3.org/2000/svg'

/** The height of a tilt in a half of the panel as high as `half`: ticks are evenly spaced. */
export function tiltY(degrees: number, half: number) {
  const { steps } = TILT
  let at = steps.length - 1
  const margin = half / steps.length
  for (let i = 1; i < steps.length; i++)
    if (degrees <= steps[i]!) {
      at = i - 1 + (degrees - steps[i - 1]!) / (steps[i]! - steps[i - 1]!)
      break
    }
  return half - margin - (at / (steps.length - 1)) * (half - 2 * margin)
}

/** A part of the panel that the pointer is told about: invisible, over the rest. */
const tip = (title: string, x: number, y: number, width: number, height: number) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="transparent" style="pointer-events:all" data-tip-side="left" title="${title}"/>`

/** What is under the pointer: a button of a floor, the rest of the lower half, or the upper half. */
type Hit = { zone: 'tilt' | 'floor' } | { zone: 'button'; n: number }

export function createPanel(
  parent: HTMLElement,
  on: {
    tilt: (degrees: number) => void
    floor: (floor: number) => void
    see: (floor: number, seen: boolean) => void
  },
): Panel {
  /** The whole width: the lower half, the upper one is `PANEL.width` of it, at the right. */
  const W = PANEL.width + PANEL.wider
  const root = document.createElement('div')
  root.dataset.panel = 'camera'
  // the tooltips of its parts are beside the panel, not beside the part
  root.dataset.tipEdge = ''
  Object.assign(root.style, {
    position: 'absolute',
    right: '0',
    bottom: `${PANEL.bottom}px`,
    width: `${W}px`,
    height: `${PANEL.height * 100}%`,
    boxSizing: 'border-box',
    zIndex: '7',
    touchAction: 'none',
    userSelect: 'none',
    cursor: 'pointer',
    transition: 'opacity 0.4s',
    // only the shape of the panel takes the pointer, not its empty corner
    pointerEvents: 'none',
  })
  const svg = document.createElementNS(NS, 'svg')
  svg.style.cssText = 'display:block;width:100%;height:100%'
  root.append(svg)
  parent.append(root)

  let colors: Pick<Theme, 'background' | 'grid' | 'offText' | 'selected'> | undefined
  /** The arrow that the pointer is over, or that is being dragged. */
  let hot: 'tilt' | 'floor' | undefined
  /** The floor of the button that the pointer is over. */
  let lit: number | undefined
  let height = 0
  let shown: readonly number[] = []
  let hidden: ReadonlySet<number> = new Set()
  let occupied: ReadonlySet<number> = new Set()
  let now = 0
  let floor = 0
  let drawn = ''
  let over: number | undefined
  let dot: SVGElement | undefined
  let tiltMark: SVGElement | undefined
  let floorMark: SVGElement | undefined
  let ticks: SVGElement[] = []
  let buttons = new Map<number, SVGElement>()

  const half = () => height / 2
  /** The floor 0 is at the middle of the lower half, each floor is as far above it as it is high: buttons and arrow agree. */
  const reach = () => Math.max(1, ...shown.map(Math.abs)) + 0.5
  const step = () => Math.min(PANEL.apart, (half() / 2 - PANEL.margin) / reach())
  const yOfFloor = (n: number) => half() + half() / 2 - n * step()
  /** Where the buttons start, and where the ticks of the tilt. */
  const buttonX = W - PANEL.to
  const tickX = PANEL.wider

  /** The outline: the upper half is narrower, and the corner of the step is round. The right edge is out of sight. */
  function outline() {
    const [e, h, H] = [0.5, half(), height]
    const r = Math.min(PANEL.radius, (H - 2 * e) / 2)
    const s = Math.min(PANEL.radius, PANEL.wider)
    const x = tickX + e
    return [
      `M${W + 1} ${e} H${x + r} A${r} ${r} 0 0 0 ${x} ${e + r} V${h}`,
      PANEL.wider ? `H${e + s} A${s} ${s} 0 0 0 ${e} ${h + s}` : '',
      `V${H - e - r} A${r} ${r} 0 0 0 ${e + r} ${H - e} H${W + 1} Z`,
    ].join(' ')
  }

  function render() {
    if (!colors) return
    height = root.clientHeight
    const key = [height, shown.join(), [...hidden].join(), [...occupied].join(), colors.grid].join(
      '|',
    )
    if (key === drawn) return
    drawn = key
    const line = colors.grid
    const fill = `color-mix(in oklab, ${colors.background} 75%, ${colors.offText})`
    const parts: string[] = [
      `<path d="${outline()}" fill="color-mix(in srgb, ${colors.background} 85%, transparent)" stroke="${line}" style="pointer-events:all"/>`,
      `<line x1="${tickX}" x2="${W}" y1="${half()}" y2="${half()}" stroke="${line}"/>`,
    ]
    for (const degrees of TILT.steps) {
      const y = tiltY(degrees, half())
      const end = degrees === TILT.steps[0] || degrees === TILT.steps[TILT.steps.length - 1]
      parts.push(
        `<line data-tilt="${degrees}" x1="${tickX + 1 + PANEL.gap}" x2="${tickX + 1 + PANEL.gap + (end ? PANEL.tickEnds : PANEL.tickBetween)}" y1="${y}" y2="${y}" stroke="${line}"/>`,
      )
    }
    parts.push(arrow('data-tilt-mark', W, -1))
    for (const n of shown) {
      const [y0, y1] = [yOfFloor(n) - step() / 2, yOfFloor(n) + step() / 2]
      // the track that the arrow runs along: a press on it goes to the floor
      parts.push(
        `<rect data-slot="${n}" x="0" y="${y0}" width="${buttonX}" height="${step()}" fill="transparent"/>`,
      )
      if (!occupied.has(n)) continue
      const r = Math.min(PANEL.round, step() / 2)
      // a group of buttons has its outer corners round, one on its own both, and the
      // sides that meet share one line
      const [up, down] = [!occupied.has(n + 1), !occupied.has(n - 1)]
      const [ru, rd] = [up ? r : 0, down ? r : 0]
      parts.push(
        `<path data-floor="${n}" data-seen="${!hidden.has(n)}" d="M${W} ${y0} H${buttonX + ru} ${ru ? `A${ru} ${ru} 0 0 0 ${buttonX} ${y0 + ru}` : ''} V${y1 - rd} ${rd ? `A${rd} ${rd} 0 0 0 ${buttonX + rd} ${y1}` : ''} H${W}" fill="${hidden.has(n) ? 'none' : fill}" stroke="${line}"/>`,
      )
    }
    parts.push(`<circle data-dot r="0" fill="${colors.offText}"/>`)
    if (shown.length) parts.push(arrow('data-floor-mark', 1 + PANEL.gap, 1))
    // what the pointer is told about, over all the rest
    parts.push(tip('Tilt (Shift+Up/Down)', tickX, 0, W - tickX, half()))
    // the lower half is one thing to press: one tip, and the buttons of floors over it
    parts.push(tip('Floor', 0, half(), W, height - half()))
    for (const n of shown) {
      if (!occupied.has(n)) continue
      const y0 = yOfFloor(n) - step() / 2
      parts.push(
        tip(`${hidden.has(n) ? 'Show' : 'Hide'} floor ${n}`, buttonX, y0, W - buttonX, step()),
      )
    }
    svg.innerHTML = parts.join('')
    tiltMark = svg.querySelector<SVGElement>('[data-tilt-mark]') ?? undefined
    floorMark = svg.querySelector<SVGElement>('[data-floor-mark]') ?? undefined
    dot = svg.querySelector<SVGElement>('[data-dot]') ?? undefined
    ticks = [...svg.querySelectorAll<SVGElement>('[data-tilt]')]
    buttons = new Map(
      [...svg.querySelectorAll<SVGElement>('[data-floor]')].map((e) => [
        +e.getAttribute('data-floor')!,
        e,
      ]),
    )
    place()
  }

  /** An arrow at an edge, its base there and its tip `toward` that way (1 right, -1 left). */
  function arrow(name: string, edge: number, toward: 1 | -1) {
    const [long, high] = PANEL.arrow
    return `<path ${name} d="M${edge} ${-high / 2} L${edge + toward * long} 0 L${edge} ${high / 2}" fill="${colors!.grid}" stroke="${colors!.grid}"/>`
  }

  function place() {
    tiltMark?.setAttribute('transform', `translate(0 ${tiltY(now, half())})`)
    floorMark?.setAttribute('transform', `translate(0 ${yOfFloor(floor)})`)
    // the dot of the floor of the node under the pointer, for what there is to tell apart
    const alone = occupied.size < 2
    dot?.setAttribute('cx', `${buttonX + PANEL.to / 2}`)
    dot?.setAttribute('cy', `${over === undefined ? 0 : yOfFloor(over)}`)
    dot?.setAttribute(
      'r',
      over === undefined || alone ? '0' : `${Math.max(PANEL.dot, step() * 0.3) / 2}`,
    )
    paint()
  }

  /** The colours that the pointer changes: the arrows, the ticks and the border of a button. */
  function paint() {
    if (!colors) return
    for (const [mark, name] of [
      [tiltMark, 'tilt'],
      [floorMark, 'floor'],
    ] as const) {
      const color = hot === name ? colors.selected : colors.grid
      mark?.setAttribute('fill', color)
      mark?.setAttribute('stroke', color)
    }
    for (const tick of ticks)
      tick.setAttribute('stroke', hot === 'tilt' ? colors.selected : colors.grid)
    for (const [n, button] of buttons) {
      const on = n === lit
      button.setAttribute('stroke', on ? colors.selected : colors.grid)
      // the lit border is over the one of its neighbour, where they meet
      if (on && dot && button.nextSibling !== dot) svg.insertBefore(button, dot)
    }
  }

  /** The floor whose track is at this height, the end ones reaching beyond the panel. */
  const floorAt = (y: number) =>
    Math.min(
      shown[0]!,
      Math.max(shown[shown.length - 1]!, Math.round((half() + half() / 2 - y) / step())),
    )

  /** What is under a pointer: relative to the panel. */
  function hit(event: PointerEvent): Hit {
    const box = root.getBoundingClientRect()
    const [x, y] = [event.clientX - box.left, event.clientY - box.top]
    if (y < half()) return { zone: 'tilt' }
    if (!shown.length) return { zone: 'floor' }
    const n = floorAt(y)
    if (x >= buttonX && occupied.has(n) && Math.abs(y - yOfFloor(n)) <= step() / 2)
      return { zone: 'button', n }
    return { zone: 'floor' }
  }

  /** What a press at this height chooses, and tells it. */
  function choose(event: PointerEvent, first: boolean) {
    const found = hit(event)
    if (found.zone === 'tilt') {
      const y = event.clientY - root.getBoundingClientRect().top
      let best = 0
      let off = Infinity
      for (const degrees of TILT.steps) {
        const apart = Math.abs(tiltY(degrees, half()) - y)
        if (apart < off) [best, off] = [degrees, apart]
      }
      on.tilt(best)
    } else if (found.zone === 'button') {
      // a button shows or hides its floor
      if (first) on.see(found.n, hidden.has(found.n))
    } else if (shown.length) {
      on.floor(floorAt(event.clientY - root.getBoundingClientRect().top))
    }
  }

  const light = (found: Hit | undefined) => {
    const next = found?.zone === 'button' ? undefined : found?.zone
    const button = found?.zone === 'button' ? found.n : undefined
    if (next === hot && button === lit) return
    hot = next
    lit = button
    place()
  }
  let pointer: number | undefined
  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    pointer = event.pointerId
    root.setPointerCapture(event.pointerId)
    event.stopPropagation()
    choose(event, true)
  })
  root.addEventListener('pointermove', (event) => {
    if (event.pointerId === pointer) choose(event, false)
    else if (pointer === undefined) light(hit(event))
  })
  root.addEventListener('pointerleave', () => pointer === undefined && light(undefined))
  const release = (event: PointerEvent) => {
    if (event.pointerId === pointer) {
      pointer = undefined
      light(root.matches(':hover') ? hit(event) : undefined)
    }
  }
  root.addEventListener('pointerup', release)
  root.addEventListener('pointercancel', release)
  root.addEventListener('wheel', (event) => event.preventDefault(), { passive: false })
  const watch = new ResizeObserver(() => render())
  watch.observe(root)

  return {
    setTheme(theme) {
      colors = theme
      drawn = ''
      render()
    },
    tilt(value) {
      now = value
      if (!tiltMark) render()
      place()
    },
    floors(list, off, full) {
      shown = list
      hidden = off
      occupied = full
      render()
    },
    hover(floor) {
      if (floor === over) return
      over = floor
      place()
    },
    pin(on) {
      root.style.position = on ? 'fixed' : 'absolute'
    },
    fade(faded) {
      root.style.opacity = faded ? '0' : '1'
    },
    height(value) {
      floor = value
      place()
    },
    destroy() {
      watch.disconnect()
      root.remove()
    },
  }
}
