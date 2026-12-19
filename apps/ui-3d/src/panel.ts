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

export function createPanel(
  parent: HTMLElement,
  on: {
    tilt: (degrees: number) => void
    floor: (floor: number) => void
    see: (floor: number, seen: boolean) => void
  },
): Panel {
  const root = document.createElement('div')
  root.dataset.panel = 'camera'
  Object.assign(root.style, {
    position: 'absolute',
    right: '0',
    bottom: `${PANEL.bottom}px`,
    width: `${PANEL.width}px`,
    height: `${PANEL.height * 100}%`,
    boxSizing: 'border-box',
    borderStyle: 'solid',
    borderWidth: '1px 0 1px 1px',
    borderRadius: `${PANEL.radius}px 0 0 ${PANEL.radius}px`,
    overflow: 'hidden',
    zIndex: '7',
    touchAction: 'none',
    userSelect: 'none',
    cursor: 'pointer',
    transition: 'opacity 0.4s',
  })
  const svg = document.createElementNS(NS, 'svg')
  svg.style.cssText = 'display:block;width:100%;height:100%'
  root.append(svg)
  parent.append(root)

  let colors: Pick<Theme, 'background' | 'grid' | 'offText' | 'selected'> | undefined
  /** The arrow that the pointer is over, or that is being dragged. */
  let hot: 'tilt' | 'floor' | undefined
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

  const half = () => height / 2
  /** The floor 0 is at the middle of the lower half, each floor is as far above it as it is high: buttons and arrow agree. */
  const reach = () => Math.max(1, ...shown.map(Math.abs)) + 0.5
  const step = () => Math.min(PANEL.apart, (half() / 2 - PANEL.margin) / reach())
  const yOfFloor = (n: number) => half() + half() / 2 - n * step()

  function render() {
    if (!colors) return
    height = root.clientHeight
    const key = [height, shown.join(), [...hidden].join(), [...occupied].join(), colors.grid].join(
      '|',
    )
    if (key === drawn) return
    drawn = key
    root.style.background = `color-mix(in srgb, ${colors.background} 85%, transparent)`
    root.style.borderColor = colors.grid
    const line = colors.grid
    const fill = `color-mix(in oklab, ${colors.background} 75%, ${colors.offText})`
    const w = PANEL.width
    const parts: string[] = [
      `<line x1="0" x2="${w}" y1="${half()}" y2="${half()}" stroke="${line}"/>`,
    ]
    for (const degrees of TILT.steps) {
      const y = tiltY(degrees, half())
      parts.push(
        `<line data-tilt="${degrees}" x1="0" x2="${PANEL.to}" y1="${y}" y2="${y}" stroke="${line}"/>`,
      )
    }
    parts.push(arrow('data-tilt-mark'))
    for (const n of shown) {
      const [y0, y1] = [yOfFloor(n) - step() / 2, yOfFloor(n) + step() / 2]
      // the track that the arrow runs along: a press on it goes to the floor
      parts.push(
        `<rect data-slot="${n}" x="${PANEL.to}" y="${y0}" width="${w - PANEL.to}" height="${step()}" fill="transparent"/>`,
      )
      if (!occupied.has(n)) continue
      const r = Math.min(PANEL.round, step() / 2)
      const to = PANEL.to
      // a group of buttons has its outer corners round, one on its own both, and the
      // sides that meet share one line
      const [up, down] = [!occupied.has(n + 1), !occupied.has(n - 1)]
      const [ru, rd] = [up ? r : 0, down ? r : 0]
      parts.push(
        `<path data-floor="${n}" data-seen="${!hidden.has(n)}" d="M0 ${y0} H${to - ru} ${ru ? `A${ru} ${ru} 0 0 1 ${to} ${y0 + ru}` : ''} V${y1 - rd} ${rd ? `A${rd} ${rd} 0 0 1 ${to - rd} ${y1}` : ''} H0 Z" fill="${hidden.has(n) ? 'none' : fill}" stroke="${line}"/>`,
      )
    }
    parts.push(`<circle data-dot r="0" fill="${colors.offText}"/>`)
    if (shown.length) parts.push(arrow('data-floor-mark'))
    svg.innerHTML = parts.join('')
    tiltMark = svg.querySelector<SVGElement>('[data-tilt-mark]') ?? undefined
    floorMark = svg.querySelector<SVGElement>('[data-floor-mark]') ?? undefined
    dot = svg.querySelector<SVGElement>('[data-dot]') ?? undefined
    place()
  }

  /** An arrow at the right edge, pointing in. */
  function arrow(name: string) {
    const [long, high] = PANEL.arrow
    const w = PANEL.width
    return `<path ${name} d="M${w} ${-high / 2} L${w - long} 0 L${w} ${high / 2}" fill="${colors!.grid}" stroke="${colors!.grid}"/>`
  }

  function place() {
    tiltMark?.setAttribute('transform', `translate(0 ${tiltY(now, half())})`)
    floorMark?.setAttribute('transform', `translate(0 ${yOfFloor(floor)})`)
    // the dot of the floor of the node under the pointer, for what there is to tell apart
    const alone = occupied.size < 2
    dot?.setAttribute('cx', `${PANEL.to / 2}`)
    dot?.setAttribute('cy', `${over === undefined ? 0 : yOfFloor(over)}`)
    dot?.setAttribute(
      'r',
      over === undefined || alone ? '0' : `${Math.max(PANEL.dot, step() * 0.3) / 2}`,
    )
    if (!colors) return
    for (const [mark, name] of [
      [tiltMark, 'tilt'],
      [floorMark, 'floor'],
    ] as const) {
      const color = hot === name ? colors.selected : colors.grid
      mark?.setAttribute('fill', color)
      mark?.setAttribute('stroke', color)
    }
  }

  /** What a press at this height chooses, and tells it. */
  function choose(event: PointerEvent, first: boolean) {
    const y = event.clientY - root.getBoundingClientRect().top
    if (y < half()) {
      let best = 0
      let off = Infinity
      for (const degrees of TILT.steps) {
        const apart = Math.abs(tiltY(degrees, half()) - y)
        if (apart < off) [best, off] = [degrees, apart]
      }
      on.tilt(best)
      return
    }
    if (!shown.length) return
    const n = Math.min(
      shown[0]!,
      Math.max(shown[shown.length - 1]!, Math.round((half() + half() / 2 - y) / step())),
    )
    const x = event.clientX - root.getBoundingClientRect().left
    // a button shows or hides its floor, the track beside it goes to the floor
    if (x < PANEL.to) {
      if (first && occupied.has(n)) on.see(n, hidden.has(n))
      return
    }
    on.floor(n)
  }

  /** The arrow that a press at this place would move. */
  const zoneOf = (event: PointerEvent) => {
    const box = root.getBoundingClientRect()
    if (event.clientY - box.top < half()) return 'tilt'
    return event.clientX - box.left >= PANEL.to ? 'floor' : undefined
  }
  const light = (next: typeof hot) => {
    if (next === hot) return
    hot = next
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
    else if (pointer === undefined) light(zoneOf(event))
  })
  root.addEventListener('pointerleave', () => pointer === undefined && light(undefined))
  const release = (event: PointerEvent) => {
    if (event.pointerId === pointer) {
      pointer = undefined
      light(root.matches(':hover') ? zoneOf(event) : undefined)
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
