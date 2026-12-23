import { emptyGraph, type Graph, type NodeLive } from '@wada-wada/graph'
import { Ticker } from 'pixi.js'
import { beforeEach, expect, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { createView, type View, type ViewState } from '../../src/index.ts'
import { MOTION, NODE, PANEL, RING } from '../../src/config.ts'
import { tiltY } from '../../src/panel.ts'
import { placeOf } from '../../src/ports.ts'
import { edge, node } from '../graph.ts'

export const idle: ViewState = {
  graph: emptyGraph(),
  selected: [],
  playing: false,
  errors: 0,
  document: 0,
}

export const drone: Graph = {
  nodes: [
    node('osc', 'OscillatorNode', 0, 1),
    node('gain'),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('osc', 'gain'), edge('gain', 'out'), edge('gain', 'gain', 'gain')],
}

/** Waits until the boxes are laid out: they come a frame after the view that asked for them. */
export async function laidOut(onbuilding: { mock: { lastCall?: unknown[] } }) {
  await frames(2)
  await vi.waitFor(() => expect(onbuilding.mock.lastCall?.[0]).not.toBe(true))
  await frames(2)
}

export const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
}

/** Chooses a tilt of the camera on the panel at the side, and waits for the camera to get there. */
export async function tiltTo(element: HTMLElement, degrees: number) {
  const panel = element.querySelector<HTMLElement>('[data-panel]')!
  const { height } = panel.getBoundingClientRect()
  await userEvent.click(panel, {
    position: {
      x: PANEL.wider + PANEL.width / 2,
      y: tiltY(degrees, height / 2),
    },
  })
  await new Promise((done) => setTimeout(done, MOTION.tilt.ms + 200))
}

export function mount() {
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.replaceChildren(element)
  return element
}

/** A destination with `length` nodes in a row before it. */
export const chain = (length: number): Graph => {
  const ids = Array.from({ length }, (_, i) => `n${i}`)
  return {
    nodes: [node('out', 'AudioDestinationNode', 1, 0), ...ids.map((id) => node(id))],
    edges: ids.map((id, i) => edge(id, ids[i - 1] ?? 'out')),
  }
}

/** What a mouse does, in steps, as a drag is followed while it happens. */
export function pointer(
  canvas: HTMLCanvasElement,
  type: string,
  { x, y }: { x: number; y: number },
  held?: { button: number; buttons: number },
) {
  const box = canvas.getBoundingClientRect()
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: type === 'pointermove' ? -1 : (held?.button ?? 0),
      buttons: type === 'pointerup' ? 0 : (held?.buttons ?? 1),
      clientX: box.left + x,
      clientY: box.top + y,
    }),
  )
}

export async function pixelsOf(png: string) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  return context.getImageData(0, 0, bitmap.width, bitmap.height).data
}

/** How many pixels of two pictures (base64 png) are apart by more than a few levels: the browser does not draw the same pixels every time. */
export async function differ(a: string, b: string, tolerance = 12) {
  const [x, y] = [await pixelsOf(a), await pixelsOf(b)]
  let apart = 0
  for (let i = 0; i < x.length; i += 4)
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(x[i + c]! - y[i + c]!))) > tolerance) apart++
  return apart
}

export const live = (created: number, peak?: number): NodeLive => ({
  created,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  signal: peak === undefined ? undefined : { peak, value: 0 },
})

export const filtered = (type: string): Graph => ({
  nodes: [node('filter', type), node('out', 'AudioDestinationNode', 1, 0)],
  edges: [edge('filter', 'out')],
})

export const filterLive = (frequency: number): NodeLive => ({
  ...live(1),
  params: {
    frequency: { value: frequency, default: 350 },
    Q: { value: 1, default: 1 },
    gain: { value: 0, default: 0 },
    detune: { value: 0, default: 0 },
  },
  settings: { type: { value: 'lowpass' } },
})

/** A press at `from`, moved by `by`, and let go. */
export async function drag(
  canvas: HTMLCanvasElement,
  from: { x: number; y: number },
  by: [number, number],
) {
  const to = { x: from.x + by[0], y: from.y + by[1] }
  pointer(canvas, 'pointerdown', from)
  pointer(canvas, 'pointermove', { x: from.x + by[0] / 2, y: from.y + by[1] / 2 })
  await frames(2)
  pointer(canvas, 'pointermove', to)
  await frames(2)
  pointer(canvas, 'pointerup', to)
  await frames(3)
}

export async function knobs() {
  const element = mount()
  const on = { onselect: vi.fn(), onpreview: vi.fn(), onedit: vi.fn(), onprop: vi.fn() }
  const view = await createView(element, on)
  const show = async (more: object = {}) => {
    view.update({ ...idle, graph: filtered('BiquadFilterNode'), ...more })
    view.live({ filter: filterLive(200) })
    await frames(3)
  }
  await show()
  return { element, on, view, show, canvas: element.querySelector('canvas')! }
}

/** A place on the disc of the filter: 0,0 the middle, 1 the rim. */
export function onDisc(view: View, x: number, y: number) {
  const middle = view.locate('filter')!
  const port = view.locatePort('filter', 'in:0')!
  const radius = (Math.hypot(port.x - middle.x, port.y - middle.y) * NODE.radius) / placeOf('in')
  return { x: middle.x + x * radius, y: middle.y + y * radius }
}

export const keyboard: Graph = {
  nodes: [node('keyboard:keys', 'Keyboard', 0, 1), node('instrument:hit', 'Instrument', 1, 0)],
  edges: [{ ...edge('keyboard:keys', 'instrument:hit'), kind: 'event' }],
}

/** A node alone, with no ports: nothing is drawn but its body and what is on it. */
export const alone = (type: string): Graph => ({ nodes: [node('solo', type, 0, 0)], edges: [] })

export const later = () => new Promise((done) => setTimeout(done, 250))

export const param = (value: number, standard = value) => ({ value, default: standard })

// the HUD writes the frame rate, and the outline of a selected node turns: both are
// pinned, so that two pictures of one state are equal
export const turning = RING.speed
export function pinView() {
  beforeEach(() => {
    vi.spyOn(Ticker.prototype, 'FPS', 'get').mockReturnValue(60)
    RING.speed = 0
  })
}
