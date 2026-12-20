// The 3D view: the canvas, the camera and the pointer.
import type { NodeCell, NodeLive, Primitive } from '@wada-wada/graph'
import { DirectionalLight, Plane, Vector3, View3D, type Pointer3DEvent } from '@pixi/3d'
import { OrbitCamera } from '@pixi/3d/extras'
import { Application, Point, RendererType } from 'pixi.js'
import { annotate, annotateOffers } from './annotate.ts'
import {
  BALL,
  CAMERA,
  FLOORS,
  GRID,
  MOTION,
  NODE,
  POINTER,
  PROJECTIONS,
  TAG,
  TILT,
} from './config.ts'
import { Glide } from './ease.ts'
import { createPanel } from './panel.ts'
import { labelOf, typeName } from './labels.ts'
import { nearFor } from './depth.ts'
import { cursorCss, type CursorName } from './cursor.ts'
import { createDrag } from './drag.ts'
import { Floor } from './floor.ts'
import { groupsOf, namedGroupsOf } from './group.ts'
import { cellKey, fromWorld, toWorld, type Hex } from './hex.ts'
import { cellsOf, nearestShift, widthOf } from './footprint.ts'
import { fits, paramsOf } from './connect.ts'
import { createHud } from './hud.ts'
import { editableOf } from './nodes/index.ts'
import { onButton } from './nodes/clip.ts'
import { createKnob, discOf } from './knob.ts'
import type { ViewState } from './hud-text.ts'
import { createPiano } from './piano.ts'
import { linkAt } from './pick.ts'
import { Scene } from './scene.ts'
import { targetAt, type Target } from './target.ts'
import { themeOf, type ThemeName } from './theme.ts'
import type { Vec3 } from './line.ts'

export interface View {
  update(state: ViewState): void
  /** What the nodes are doing now, by id. Apart from `update`, as it changes many times a second. */
  live(nodes: Record<string, NodeLive>): void
  /** How strongly a link glows, 0 to 1, for tests. */
  glow(link: string): number | undefined
  /** Where a node, or the middle of a link, is on screen, in CSS pixels from the element's top left. */
  locate(id: string): { x: number; y: number } | undefined
  /** Where a connection point of a node is on screen, for tests. */
  locatePort(node: string, port: string): { x: number; y: number } | undefined
  /** The values named around the selected node, for tests. */
  annotations(): string[]
  /** Where the name of a value is on screen, for tests. */
  locateEntry(param: string): { x: number; y: number } | undefined
  /** Looks at all of the graph again, head on. */
  resetView(): void
  /** Moves the selected nodes up or down by floors, to the same cells or else the nearest that fit them all. */
  shiftFloor(by: number): void
  /** Shows a key of a keyboard as held, or none of it: for notes that come from elsewhere. */
  hit(node: string, notes?: number | readonly number[]): void
  /** The notes that are sent to a keyboard or a pad now, shown as a dot on its keys. */
  heard(node: string, notes: readonly number[]): void
  /** A note starts or ends on a MIDI monitor. */
  note(node: string, note: number, on: boolean): void
  /** The cell of every node now. */
  cells(): Record<string, NodeCell>
  /**
   * Shows nodes in other cells without writing them: nothing is changed but the picture, and
   * what plays does not know. Cells of nodes that are not there are left out, floors are kept.
   * Without cells it shows the saved ones again.
   */
  preview(cells?: Record<string, NodeCell>): void
  /** The floor that the camera is on now: where new nodes go. */
  floor(): number
  /** Whether a node, or one of a type that is to be added, can have the cell: no node on any floor covers it, those of the node itself apart. */
  fits(cell: NodeCell, who: { node: string } | { type: string }): boolean
  /** The cell for a new node of this type: the cell last clicked, else the first free one to its right, free on every floor. It is written with the floor that is asked for, else the one of the camera. */
  freeCell(type: string, floor?: number): NodeCell
  /** Makes the cell under a point of the page the one that a new node goes to, as if it was clicked. */
  pointAt(clientX: number, clientY: number): void
  /** Cells for new nodes that keep their places to each other: the block goes near the cell last clicked, on free cells. */
  freeCells(relative: Record<string, NodeCell>): Record<string, NodeCell>
  /** How often the scene was rebuilt, for tests. */
  readonly builds: number
  destroy(): void
}

/** Changes when nodes, links or saved places do, in whatever order they come. */
const signature = ({ graph, cells }: ViewState) =>
  JSON.stringify([
    cells ?? {},
    graph.nodes
      .map((n) => `${n.id} ${n.type} ${n.inputs} ${n.outputs}`)
      .toSorted((a, b) => a.localeCompare(b)),
    graph.edges
      .map((e) => `${e.id} ${e.from} ${e.to} ${e.kind} ${e.param} ${e.output} ${e.input}`)
      .toSorted((a, b) => a.localeCompare(b)),
  ])

type Corner = { x: number; y: number }

/** A text along an edge of a cell. */
type Tag = { text: string; from: Corner; to: Corner; trim?: 'start'; below?: boolean }

/** What is written along the two lower edges of a cell, as far as the edges are long enough. */
function edgeTags(
  node: { id: string; type: string },
  name: unknown,
  type: unknown,
  first: { left: Corner; bottom: Corner },
  last: { bottom: Corner; right: Corner },
) {
  const list: Tag[] = []
  // the name along the lower left edge of the first cell, the type along the lower right
  // edge of the last: they are the same cell for a node of one
  const edges = [
    // the end of a path says more than its start: that is what stays
    {
      text: name ? spaced(node.id) : '',
      from: first.left,
      to: first.bottom,
      short: undefined,
      trim: 'start' as const,
    },
    {
      text: type ? typeName(node.type) : '',
      from: last.bottom,
      to: last.right,
      short: labelOf(node.type),
      trim: undefined,
    },
  ]
  for (const { text, from, to, short, trim } of edges) {
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    // the same for every node, so that nothing appears when one is selected: there is room
    // for the ring of a selected one
    if (!text || length < clear) continue
    if (short === undefined || length >= TAG.abbreviate) {
      list.push({ text, from, to, trim })
      continue
    }
    // an abbreviation is shown whole, or not at all
    if (short.length * TAG.font * TAG.glyph <= length - 2 * TAG.font)
      list.push({ text: short, from, to })
  }
  return list
}

/** Names are paths, which are easier to read with room around the slashes. */
const spaced = (id: string) => id.replaceAll('/', ' / ')

/**
 * The shortest edge, in pixels, that leaves room between the outline of a node and the
 * edge of its cell for a line of text: the gap is a part of the edge in length.
 */
const clear = (TAG.lift + TAG.font) / (Math.sqrt(3) / 2 - BALL.radius)

const isOutput = (_node: string, port: { kind: string }) => port.kind === 'out'

/** How far the view sees to the side per unit of distance, for a field of view in degrees. */
const slopeOf = (fov: number) => Math.tan((fov * Math.PI) / 360)

/** The projection for a tilt: straight from above, or tilted. */
const projectionFor = (degrees: number) => (degrees > 0 ? PROJECTIONS.tilted : PROJECTIONS.topDown)

export async function createView(
  element: HTMLElement,
  options: {
    onselect: (id: string | undefined, add: boolean) => void
    /** The user dropped a node: the cell of every node. */
    onmove?: (cells: Record<string, NodeCell>) => void
    /** A value of a node is being chosen. */
    onpreview?: (node: string, param: string, value: number) => void
    /** A value of a node was chosen. */
    onedit?: (node: string, param: string, value: number) => void
    /** A property of a node was chosen. */
    onprop?: (node: string, prop: string, value: Primitive) => void
    /** A cable was drawn from one node to another, to a parameter of it or not. */
    onconnect?: (from: string, to: string, param?: string) => void
    /** A key of a keyboard went down while playing, as a MIDI note, and came up. */
    onplay?: (node: string, note: number) => void
    onrelease?: (node: string, note: number) => void
    /** A clip was clicked while the code runs, to start or stop it. */
    onclip?: (node: string) => void
  },
): Promise<View> {
  let themed: ThemeName = 'neon'
  const first = themeOf(themed)
  const app = new Application()
  await app.init({
    resizeTo: element,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(devicePixelRatio, 2),
    background: first.background,
  })
  if (app.renderer.type === RendererType.CANVAS) {
    app.destroy(true)
    throw new Error('this browser gives no WebGL or WebGPU')
  }
  element.append(app.canvas)
  // Pixi listens passively: a pinch, which is a wheel with Ctrl, would zoom the page too
  app.canvas.addEventListener('wheel', (event) => event.preventDefault(), { passive: false })

  const view = new View3D({
    autoResize: true,
    environment: { skyColor: first.sky, groundColor: first.ground, intensity: 0.9 },
  })
  const sun = new DirectionalLight({ intensity: 2 })
  sun.rotation.set(-0.7, 0.5, 0)
  view.root.addChild(sun)
  const scene = new Scene(app.renderer, first)
  const floor = new Floor(first)
  view.root.addChild(floor.root, scene.root)
  // a press on a name in the legend takes the value that it names
  const hud = createHud(first, {
    press: (param, event) => {
      // the names of inputs only tell
      if (param.startsWith('port:')) return
      const id = state?.selected[0]
      if (id !== undefined) knob.pressEntry(id, param, event)
    },
    release: (event) => knob.release(event),
  })
  hud.setTheme(first)
  app.stage.addChild(view, hud.notes, hud.text)
  view.camera.fov = CAMERA.fov

  let orbit: OrbitCamera | undefined
  /** The tilt of the camera in degrees, and the height of what it looks at: the floor that it is on. */
  const tilt = new Glide(0)
  const floorZ = new Glide(0)
  const arrowZ = () => floorZ.value
  const currentFloor = () => Math.round(arrowZ() / FLOORS.gap)
  /** The floors that are not seen. */
  const hidden = new Set<number>()
  let reach = CAMERA.minFrame
  /** How far the view is turned about the vertical, and the field of view now. */
  const yaw = new Glide(0)
  let fovNow = CAMERA.fov
  const perspective = () => view.camera.mode === 'perspective'
  /** Where the camera was put. It is still there until the user moves it. */
  const placed = new Vector3()

  /** Puts the camera where the tilt and the floor say, looking at the point that the orbit has. */
  function aimCamera(turn = true) {
    if (!orbit) return
    const { target } = orbit
    target.z = floorZ.value
    const angle = (Math.min(tilt.value, TILT.limit) * Math.PI) / 180
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
    const turned = (yaw.value * Math.PI) / 180
    const [ys, yc] = [Math.sin(turned), Math.cos(turned)]
    // from above (tilt 0) to along the floor (90), turned about the vertical by the yaw
    view.camera.position.set(
      target.x + reach * sin * ys,
      target.y - reach * sin * yc,
      target.z + reach * cos,
    )
    if (turn) view.camera.lookAt(target, { x: -cos * ys, y: cos * yc, z: sin })
  }

  /** The field of view of the lens, which glides, and whether it is on its way to the orthographic camera. */
  const lens = new Glide(CAMERA.fov)
  let toOrthographic = false

  /**
   * Goes over to a projection. An orthographic camera is a perspective one from far away
   * with a narrow lens, so it goes over by widening or narrowing the lens while the camera
   * comes closer or goes back: what is at the middle stays the same size all the way.
   */
  function lookAs({ orthographic, fov, yaw: to }: (typeof PROJECTIONS)['topDown']) {
    const camera = view.camera
    const aspect = app.screen.width / app.screen.height || 1
    yaw.to(to, MOTION.tilt)
    toOrthographic = orthographic
    const wanted = orthographic ? PROJECTIONS.nearOrtho : fov
    if (!perspective()) {
      if (orthographic) return
      // as far as it takes to see as much as the orthographic camera does
      reach = camera.orthographicSize / camera.zoom / aspect / slopeOf(PROJECTIONS.nearOrtho)
      // the zoom is in the distance now: a perspective camera would apply it again
      camera.zoom = 1
      camera.mode = 'perspective'
      fovNow = PROJECTIONS.nearOrtho
      lens.jump(fovNow)
      camera.fov = fovNow
      // in place now: the next frame reads the distance from the camera
      aimCamera(false)
    }
    lens.to(wanted, MOTION.tilt)
  }

  /** Moves the lens on, with the camera at the distance that keeps the middle of the picture as it is. */
  function widen(ms: number) {
    if (!perspective()) return
    const half = reach * slopeOf(fovNow)
    lens.tick(ms)
    fovNow = lens.value
    view.camera.fov = fovNow
    reach = half / slopeOf(fovNow)
    view.camera.far = Math.max(1000, reach * 3)
    if (toOrthographic && !lens.moving) {
      const aspect = app.screen.width / app.screen.height || 1
      view.camera.orthographicSize = half * aspect
      view.camera.zoom = 1
      view.camera.mode = 'orthographic'
    }
  }
  /** Looks straight at the xy plane, with all nodes in sight. */
  function frame() {
    const xs = [...scene.centers.values()].map((c) => c.x)
    const ys = [...scene.centers.values()].map((c) => c.y)
    const [x, y, width, height] = scene.centers.size
      ? [
          (Math.min(...xs) + Math.max(...xs)) / 2,
          (Math.min(...ys) + Math.max(...ys)) / 2,
          Math.max(...xs) - Math.min(...xs),
          Math.max(...ys) - Math.min(...ys),
        ]
      : [0, 0, 0, 0]
    const slope = Math.tan((CAMERA.fov * Math.PI) / 360)
    const aspect = app.screen.width / app.screen.height || 1
    const distance = Math.max(
      CAMERA.minFrame,
      (height / 2 + CAMERA.margin) / slope,
      (width / 2 + CAMERA.margin) / (slope * aspect),
    )
    // the orbit rewrites the camera from its own state: a new one starts from here
    orbit?.destroy()
    placed.set(x, y, 1)
    reach = distance
    if (CAMERA.orthographic) {
      // the half-width of what is in sight, so the same graph fills the same part of the screen
      view.camera.mode = 'orthographic'
      view.camera.zoom = 1
      view.camera.orthographicSize = Math.max(
        CAMERA.minFrame * slope * aspect,
        (height / 2 + CAMERA.margin) * aspect,
        width / 2 + CAMERA.margin,
      )
    }
    const looks = projectionFor(tilt.target)
    if (!looks.orthographic) {
      // framed head on as the orthographic camera, then over to the perspective one
      view.camera.mode = 'orthographic'
      reach = distance
      lookAs(looks)
      lens.jump(lens.target)
    }
    orbit = new OrbitCamera({
      view,
      target: { x, y, z: floorZ.value },
      // the floors lie in the xy plane: the camera turns about the x axis, from above to along it
      up: { x: 0, y: 0, z: 1 },
      minDistance: CAMERA.minDistance,
      // between the lenses the camera is far away
      maxDistance: Infinity,
      // updated below, before the ports are turned to the camera
      autoUpdate: false,
      screenSpacePanning: false,
      // a perspective camera zooms by going closer: to the middle, or the picture would shift
      zoomToCursor: !perspective(),
      // the panel turns the camera, and a press on the background pans it: see `panBy`
      enableRotate: false,
      enablePan: false,
      mouseButtons: { left: 'none', right: 'none' },
      touches: { one: 'none', two: 'zoom-pan' },
    })
    aimCamera()
  }
  frame()

  /**
   * Pans the camera by pixels. Straight down on the floor it goes over it; tilted, up and
   * down on the screen is up and down the floors, so that tilting back finds the camera
   * where it was over the floor.
   */
  function panBy(dx: number, dy: number) {
    if (!orbit) return
    const camera = view.camera
    const perPixel = perspective()
      ? (2 * reach * slopeOf(fovNow)) / view.height
      : (2 * camera.orthographicSize) / camera.zoom / view.width
    // over the floor, along the screen as it is turned about the vertical
    const turned = (yaw.value * Math.PI) / 180
    const [ys, yc] = [Math.sin(turned), Math.cos(turned)]
    orbit.target.x -= dx * perPixel * yc
    orbit.target.y -= dx * perPixel * ys
    const tilted = Math.min(1, tilt.value / TILT.steps[1]!)
    const up = dy * perPixel
    orbit.target.x -= (1 - tilted) * up * ys
    orbit.target.y += (1 - tilted) * up * yc
    if (tilted > 0) {
      const sin = Math.sin((Math.min(tilt.value, TILT.limit) * Math.PI) / 180)
      const used = [...scene.cells.keys()].map((id) => scene.floorOf(id))
      const [low, high] = [Math.min(0, ...used) - 1, Math.max(0, ...used) + 1]
      const wanted = arrowZ() + (tilted * up) / Math.max(sin, 0.5)
      const clamped = Math.min(high * FLOORS.gap, Math.max(low * FLOORS.gap, wanted))
      floorZ.jump(clamped)
    }
  }
  let panning: { pointer: number; x: number; y: number } | undefined
  view.on('pointerdown', (event) => {
    if (event.button === 0)
      panning = { pointer: event.pointerId, x: event.global.x, y: event.global.y }
  })
  view.on('globalpointermove', (event) => {
    if (!panning || event.pointerId !== panning.pointer) return
    panBy(event.global.x - panning.x, event.global.y - panning.y)
    panning.x = event.global.x
    panning.y = event.global.y
  })
  const unpan = (event: Pointer3DEvent) => {
    if (event.pointerId === panning?.pointer) panning = undefined
  }
  view.on('pointerup', unpan)
  view.on('pointerupoutside', unpan)
  view.on('pointercancel', unpan)
  const untouched = () =>
    !!orbit &&
    Math.hypot(orbit.target.x - placed.x, orbit.target.y - placed.y) < 1e-3 &&
    Math.abs(view.camera.zoom - placed.z) < 1e-3

  /** Where the user put nodes. Kept until saved places or another document come. */
  const dropped = new Map<string, Hex>()
  /** The saved places that `dropped` goes on top of. */
  let saved = '{}'
  /** A node was dropped, and has yet to arrive. */
  let moved = false
  /** The floors that go with `dropped`. */
  const droppedFloors = new Map<string, number>()
  /** The floor that is written down for a node, 0 when it has two numbers only. */
  const floorPins = () =>
    new Map<string, number>([
      ...Object.entries(state?.cells ?? {}).map(([id, c]) => [id, c[2] ?? 0] as const),
      ...droppedFloors,
    ])
  /** A cell as it is written: a third number only for a floor other than the first. */
  const written = (
    id: string,
    { q, r }: Hex,
    floor = scene.floorOf(id),
  ): [number, number] | [number, number, number] => (floor ? [q, r, floor] : [q, r])
  /** Cells that are only shown, over the saved ones and those dropped. */
  const previewed = new Map<string, Hex>()
  const pins = () =>
    new Map<string, Hex>([
      ...Object.entries(state?.cells ?? {}).map(([id, [q, r]]) => [id, { q, r }] as const),
      ...dropped,
      ...previewed,
    ])
  let state: ViewState | undefined
  let built = ''
  let builds = 0
  let framed: number | undefined
  let count = 0
  let shown: number | undefined

  /** Drops what was of another document, or of other saved places. */
  function forgetOutdated({ document, cells }: ViewState) {
    if (document !== shown) {
      drag.cancel()
      wiring = undefined
      knob.cancel()
      piano.cancel()
      // not on the first one, which is also how it starts
      if (shown !== undefined) {
        dropped.clear()
        droppedFloors.clear()
        previewed.clear()
        hidden.clear()
        scene.forget()
        built = ''
      }
      shown = document
    }
    const places = JSON.stringify(cells ?? {})
    if (places !== saved) {
      saved = places
      dropped.clear()
      droppedFloors.clear()
      // what was shown is now written, or is not wanted any more
      previewed.clear()
    }
  }

  /** Takes another theme, which the next build draws with. */
  function paint(name: ThemeName) {
    if (name === themed) return
    themed = name
    const theme = themeOf(name)
    scene.setTheme(theme)
    floor.setTheme(theme)
    panel.setTheme(theme)
    hud.setTheme(theme)
    app.renderer.background.color = theme.background
    view.environment = { skyColor: theme.sky, groundColor: theme.ground, intensity: 0.9 }
    built = ''
  }

  /** The outlines around the cells of nodes made in one function. */
  function outline() {
    if (!state) return
    floor.group(
      litGroups(state)
        .filter(({ floor: n }) => !hidden.has(n))
        .map(({ cells, chosen, z }) => ({ cells, chosen, z })),
    )
  }
  /** The groups with their cells, and whether one is lit: a member is selected or under the pointer, or the pointer is over a cell. */
  function litGroups(now: ViewState) {
    const chosen = new Set([...now.selected, scene.hoveredNode])
    return namedGroupsOf(now.graph).flatMap(({ name, ids }) => {
      // the members on one floor are one outline
      const levels = [...new Set(ids.map((id) => scene.floorOf(id)))]
      return levels.map((n) => {
        const cells = ids
          .filter((id) => scene.floorOf(id) === n)
          .flatMap((id) => {
            const anchor = scene.cells.get(id)
            return anchor ? cellsOf(anchor, scene.widthOf(id)) : []
          })
        return {
          name,
          cells,
          z: scene.zOf(n),
          floor: n,
          chosen:
            ids.some((id) => chosen.has(id)) ||
            (overCell !== undefined &&
              n === currentFloor() &&
              cells.some((c) => cellKey(c) === cellKey(overCell!))),
        }
      })
    })
  }
  /** The cell under the pointer: a group lights up over any of its cells, not only its balls. */
  let overCell: Hex | undefined
  function pointOver(next: Hex | undefined) {
    if (next && overCell && cellKey(next) === cellKey(overCell)) return
    if (!next && !overCell) return
    overCell = next
    outline()
  }

  /**
   * A run gives the graph in pieces: follow it while the camera was left alone, but not
   * when it shrinks: a node taken away leaves the view where it is.
   */
  function follow(now: ViewState, changed: boolean) {
    const shrunk = now.graph.nodes.length < count
    if (changed) count = now.graph.nodes.length
    if (
      now.graph.nodes.length &&
      (framed !== now.document || (changed && !shrunk && untouched()))
    ) {
      frame()
      framed = now.document
    }
  }

  /** Brings the scene up to date with the last state. */
  function sync() {
    if (!state) return
    forgetOutdated(state)
    paint(state.theme ?? 'neon')
    const next = signature(state)
    // a rebuild would take the node out of the hand: it waits for the drop
    const changed = next !== built && !drag.busy
    if (changed) {
      scene.build(state.graph, pins(), floorPins())
      cover()
      built = next
      builds++
    }
    // no note goes on without something to let it go
    if (!state.playing || (piano.id !== undefined && !scene.centers.has(piano.id))) piano.cancel()
    scene.refreshMidi(state.graph)
    scene.setLocked(state.locked ?? {})
    scene.show(state.selected, state.wireframe ?? false, state.balls ?? false)
    scene.setLabels(state.labels ? (state.classLabels ?? {}) : {})
    scene.setFacingPorts(state.facingPorts ?? false)
    scene.mark(state)
    floor.show(state.grid ?? false)
    outline()
    hud.update(state)
    panel.fade(state.faded ?? false)
    follow(state, changed)
  }

  /** The cells around the nodes of each floor, at the height of it. */
  const cover = () => {
    floor.cover(
      [...scene.floorCells()]
        .filter(([n]) => !hidden.has(n))
        .map(([n, cells]) => ({ cells, z: scene.zOf(n) })),
    )
    scene.setHidden(hidden)
    refreshPanel()
  }
  /** The floors that the panel shows: those with nodes, one more each way, and all between. */
  function levels() {
    const used = [...scene.cells.keys()].map((id) => scene.floorOf(id))
    const all = [...(used.length ? used : [0]), currentFloor()]
    const [low, high] = [Math.min(...all) - 1, Math.max(...all) + 1]
    return Array.from({ length: high - low + 1 }, (_, i) => low + i)
  }
  /** The floor that the panel was last given. */
  let listed = 0
  function refreshPanel() {
    listed = currentFloor()
    const used = new Set([...scene.cells.keys()].map((id) => scene.floorOf(id)))
    panel.floors(levels().toReversed(), hidden, used)
  }
  const panel = createPanel(element, {
    tilt: (degrees) => {
      tilt.to(degrees, MOTION.tilt)
      lookAs(projectionFor(degrees))
    },
    floor: (n) => floorZ.to(scene.zOf(n), MOTION.floor),
    see: (n, seen) => {
      if (seen) hidden.delete(n)
      else {
        hidden.add(n)
        // what is out of sight is not selected: nothing of it is left around
        for (const id of state?.selected ?? [])
          if (scene.floorOf(id) === n) options.onselect(id, true)
      }
      outline()
      cover()
    },
  })

  panel.setTheme(first)

  const drag = createDrag(view, scene, floor, {
    levels: () => levels().filter((n) => !hidden.has(n)),
    current: currentFloor,
    tilted: () => tilt.value >= TILT.steps[1]! / 2,
    drop(cells, floors) {
      for (const [id, cell] of cells) {
        dropped.set(id, cell)
        droppedFloors.set(id, floors.get(id) ?? scene.floorOf(id))
      }
      moved = true
      // the user is arranging: from now on the camera stays where it is
      placed.set(Infinity, Infinity, Infinity)
    },
    end() {
      cover()
      sync()
      if (!moved) return
      moved = false
      options.onmove?.(
        Object.fromEntries([...scene.cells].map(([id, cell]) => [id, written(id, cell)])),
      )
    },
  })
  const knob = createKnob(view, scene, {
    preview: (node, param, value) => options.onpreview?.(node, param, value),
    edit: (node, param, value) => options.onedit?.(node, param, value),
    prop: (node, prop, value) => {
      options.onprop?.(node, prop, value)
      // a click on a device only asks the page to choose: the node keeps what it has until then
      if (/^midi(out)?:/.test(node) && state) {
        const { graph } = state
        queueMicrotask(() => scene.refreshMidi(graph))
      }
    },
  })
  const piano = createPiano(view, scene, {
    play: (node, note) => options.onplay?.(node, note),
    release: (node, note) => options.onrelease?.(node, note),
  })
  const letKeys = () => piano.cancel()
  addEventListener('blur', letKeys)
  // the keys of a playing keyboard are for playing, the picture of a node for its
  // values, and the rest of either for moving it
  scene.onpress = (id, event) => {
    if (state?.playing && piano.press(id, event)) return
    piano.forget()
    if (knob.press(id, event)) return
    // a selected node takes the other selected ones along
    const together = state?.selected.includes(id) ? state.selected : [id]
    drag.press(id, event, together)
  }
  /** The names around the first selected node, if it has values to name. */
  let named: string[] = []
  function names(offered: ReadonlyMap<string, readonly string[]>) {
    const id = state?.selected[0]
    const face = id === undefined ? undefined : scene.faceOf(id)
    const disc = face && discOf(view, scene, id!)
    let notes: ReturnType<typeof annotate> = []
    if (disc) {
      const { middle, radius } = disc
      const anchors = face.kind
        .anchors(face.values, scene.halfOf(id!) / NODE.radius)
        .map(({ param, text, x, y, slot }) => ({
          param,
          text,
          slot,
          disabled: face.off.has(param),
          x: middle.x + x * radius,
          y: middle.y + y * radius,
        }))
      notes = annotate(anchors, middle, radius, scene.halfOf(id!) / NODE.radius)
    }
    named = notes.map((n) => n.text)
    // the inputs on offer are named between those
    const inputs = [...offered].flatMap(([node, list]) => {
      const around = discOf(view, scene, node)
      if (!around) return []
      const arrows = list.flatMap((name) => {
        const world = scene.portAt(node, `param:${name}`)
        const at = world && project(world)
        return at ? [{ param: `port:${node}:${name}`, text: name, x: at.x, y: at.y }] : []
      })
      return annotateOffers(
        arrows,
        around.middle,
        around.radius,
        node === id ? notes : [],
        scene.halfOf(node) / NODE.radius,
      )
    })
    hud.annotate([...notes, ...inputs])
  }

  /** The lower left, lower and lower right corners of a cell, on screen. */
  const corners = (cell: Hex, z: number) => {
    const { x, y } = toWorld(cell)
    return [
      project([x - (Math.sqrt(3) / 2) * GRID.cell, y - GRID.cell / 2, z]),
      project([x, y - GRID.cell, z]),
      project([x + (Math.sqrt(3) / 2) * GRID.cell, y - GRID.cell / 2, z]),
    ] as const
  }

  /** The name of each lit group, inside the upper left edge of its highest cell. */
  function groupTags() {
    const list: Tag[] = []
    for (const { name, cells, chosen, z, floor: n } of state ? litGroups(state) : []) {
      if (!chosen || hidden.has(n)) continue
      let best: { from: Corner; to: Corner } | undefined
      for (const cell of cells) {
        const { x, y } = toWorld(cell)
        const from = project([x - (Math.sqrt(3) / 2) * GRID.cell, y + GRID.cell / 2, z])
        const to = project([x, y + GRID.cell, z])
        if (from && to && (!best || to.y < best.to.y || (to.y === best.to.y && to.x < best.to.x)))
          best = { from, to }
      }
      if (best) list.push({ text: name, ...best, below: true })
    }
    return list
  }

  /**
   * The name of nodes along the lower left edge of their cell, and the type along the lower right one. The
   * selected ones and the one under the pointer always have both, the others as the state
   * asks. The further away, the shorter: the type is cut to its abbreviation, and then
   * nothing is written.
   */
  function tags() {
    const lit = new Set([...(state?.selected ?? []), scene.hoveredNode])
    const list: Tag[] = []
    list.push(...groupTags())
    for (const node of state?.graph.nodes ?? []) {
      const anchor = scene.cells.get(node.id)
      const both = lit.has(node.id)
      const [name, type] = [both || state?.names, both || state?.types]
      if (!anchor || (!name && !type) || !scene.shown(node.id)) continue
      const z = scene.centers.get(node.id)?.z ?? 0
      const [left, bottom] = corners(anchor, z)
      const [, lowest, right] = corners({ ...anchor, q: anchor.q + scene.widthOf(node.id) - 1 }, z)
      if (!left || !bottom || !lowest || !right) continue
      list.push(...edgeTags(node, name, type, { left, bottom }, { bottom: lowest, right }))
    }
    hud.tags(list)
  }

  /** The parameters that each node has now, besides those of its picture. */
  const known = new Map<string, string[]>()
  /** A cable is being drawn from the output of a node. */
  let wiring: { node: string; port: string } | undefined
  /** The node that a cable being drawn is over, or was just over. */
  let targeted: string | undefined
  /** The last place of the pointer on the canvas. */
  let at: { x: number; y: number } | undefined

  /** The node whose middle is closest to a place, if it is within its ball: where a cable goes, though balls overlap. */
  function nodeNear(place: { x: number; y: number }) {
    let found: string | undefined
    let best = BALL.radius / NODE.radius
    for (const id of scene.centers.keys()) {
      const disc = scene.shown(id) ? discOf(view, scene, id) : undefined
      if (!disc) continue
      const off = Math.hypot(place.x - disc.middle.x, place.y - disc.middle.y) / disc.radius
      if (off < best) [found, best] = [id, off]
    }
    return found
  }

  /** The port that is under a place, among those that `wanted` takes. */
  function portNear(
    place: { x: number; y: number },
    wanted: (node: string, port: { id: string; kind: 'in' | 'param' | 'out' }) => boolean,
  ) {
    let found: { node: string; port: string } | undefined
    let best = Infinity
    for (const { id } of state?.graph.nodes ?? []) {
      if (state?.unwired?.[id] || !scene.shown(id)) continue
      const disc = discOf(view, scene, id)
      if (!disc) continue
      const reach = Math.max(12, disc.radius * 0.3)
      for (const port of scene.portsOf(id)) {
        if (!wanted(id, port)) continue
        const world = scene.portAt(id, port.id)
        const there = world && project(world)
        const off = there ? Math.hypot(place.x - there.x, place.y - there.y) : Infinity
        if (off < reach && off < best) [found, best] = [{ node: id, port: port.id }, off]
      }
    }
    return found
  }

  /** The node stays the target while the pointer goes out to one of its arrows. */
  function retarget() {
    const near = at && nodeNear(at)
    const disc = targeted && discOf(view, scene, targeted)
    if (near) targeted = near
    else if (
      !disc ||
      !at ||
      Math.hypot(at.x - disc.middle.x, at.y - disc.middle.y) > disc.radius * 2.2
    )
      targeted = undefined
  }

  /** The parameters that nothing is connected to, for the nodes that a cable could go to or that the pointer is on. */
  function offers() {
    const result = new Map<string, string[]>()
    // only while a cable is drawn, and only for the node that the pointer is over
    if (!state?.connectable || !wiring) return result
    const graph = state.graph
    const source = wiring && graph.nodes.find((n) => n.id === wiring!.node)
    retarget()
    const ids = [targeted]
    for (const id of new Set(ids)) {
      const node = graph.nodes.find((n) => n.id === id)
      if (!node || state.unwired?.[node.id] || (source && !fits(source, node, 'param'))) continue
      const names = paramsOf(node, [
        ...(editableOf(node.type)?.params ?? []),
        ...(known.get(node.id) ?? []),
      ]).filter((name) => !graph.edges.some((e) => e.to === node.id && e.param === name))
      if (names.length) result.set(node.id, names)
    }
    return result
  }

  hud.fps(Math.round(app.ticker.FPS))
  /** Since the frame rate was last written. */
  let since = 0
  app.ticker.add((ticker) => {
    since += ticker.deltaMS
    if (since >= 500) {
      since = 0
      hud.fps(Math.round(app.ticker.FPS))
    }
    hud.layout(app.screen.height, state?.inset ?? 0)
    tilt.tick(ticker.deltaMS)
    floorZ.tick(ticker.deltaMS)
    panel.tilt(tilt.value)
    panel.height(arrowZ() / FLOORS.gap)
    const hovered = scene.hoveredNode
    panel.hover(hovered === undefined ? undefined : scene.floorOf(hovered))
    if (currentFloor() !== listed) refreshPanel()
    yaw.tick(ticker.deltaMS)
    if (orbit) orbit.zoomToCursor = !perspective()
    // the wheel moves the camera at once, as it comes: that is the zoom of a perspective camera
    if (perspective() && orbit) reach = view.camera.position.distanceTo(orbit.target)
    aimCamera(false)
    // returns whether the camera moved
    orbit?.update(ticker)
    // a perspective camera zooms by going closer
    if (perspective() && orbit) reach = view.camera.position.distanceTo(orbit.target)
    widen(ticker.deltaMS)
    aimCamera()
    drag.tick(ticker.deltaMS)
    scene.orient(view.camera.quaternion)
    let nearest = Infinity
    for (const center of scene.centers.values()) {
      const { x, y, z } = view.camera.position
      nearest = Math.min(nearest, Math.hypot(center.x - x, center.y - y, center.z - z))
    }
    view.camera.near = nearFor(nearest)
    scene.tick(ticker.deltaMS, state?.playing ?? false)
    const offered = offers()
    scene.setOffers(offered)
    names(offered)
    tags()
    // the cable that is being drawn, from its output to the pointer
    const start = wiring && scene.portAt(wiring.node, wiring.port)
    const from = start && project(start)
    hud.cable(from && at ? { from, to: at } : undefined)
  })

  const project = ([x, y, z]: Vec3) => {
    const point = view.worldToScreen(new Vector3(x, y, z), new Point())
    return point ? { x: point.x, y: point.y } : undefined
  }

  let down: { x: number; y: number } | undefined
  view.on('pointerdown', (event) => {
    // not on a node: what the last press on one did is no matter now
    knob.forget()
    piano.forget()
    down = { x: event.global.x, y: event.global.y }
  })
  /** The cell last clicked. */
  let pointed: Hex | undefined
  /** The cell of the floor under a point of the screen. */
  function clickedCell(at: Point) {
    const plane = new Plane().setFromNormalAndCoplanarPoint(
      new Vector3(0, 0, 1),
      new Vector3(0, 0, arrowZ()),
    )
    const flat = view.screenToWorld(at, plane)
    return flat ? fromWorld(flat.x, flat.y) : undefined
  }
  /** Ctrl + Shift: the whole group joins the selection, or all leave if all were in it. */
  function joinGroup(id: string): boolean {
    const members = state ? groupsOf(state.graph).find((ids) => ids.includes(id)) : undefined
    if (!members) return false
    const chosen = state?.selected ?? []
    const missing = members.filter((m) => !chosen.includes(m))
    for (const m of missing.length ? missing : members) options.onselect(m, true)
    return true
  }
  /** What a tap is on: a ball or a link, nothing, or `false` if it was the end of a drag. */
  function tappedId(event: Pointer3DEvent): string | undefined | false {
    const id = scene.idOf(event.target3D)
    // a press on a ball stays with the ball, so `down` is of an earlier one
    if (id !== undefined) return drag.dragged ? false : id
    if (down && Math.hypot(event.global.x - down.x, event.global.y - down.y) > POINTER.slack)
      return false
    return linkAt(event.global, scene.paths(), project)
  }
  /** A tap on a clip while playing: only its button counts, not the rest of the ball, which is to drag. */
  function clipTapped(id: string, global: Point) {
    if (state?.graph.nodes.find((n) => n.id === id)?.type !== 'Clip') return
    const disc = discOf(view, scene, id)
    if (!disc) return
    const at = {
      x: (global.x - disc.middle.x) / disc.radius,
      y: (global.y - disc.middle.y) / disc.radius,
    }
    if (onButton(at)) options.onclip?.(id)
  }
  view.on('pointertap', (event: Pointer3DEvent) => {
    // a value was changed: wherever it was let go, that is no click
    if (event.button !== 0 || knob.dragged || piano.played) return
    const tapped = tappedId(event)
    if (tapped === false) return
    const id = tapped
    // what a new node is placed at
    const cell = id === undefined ? clickedCell(event.global) : scene.cells.get(id)
    if (cell) pointed = cell
    if (id !== undefined && state?.playing && !event.shiftKey) clipTapped(id, event.global)
    if (id !== undefined && event.shiftKey && (event.ctrlKey || event.metaKey) && joinGroup(id))
      return
    options.onselect(id, id !== undefined && event.shiftKey)
  })
  /** What a press there would do, with the left button. */
  function cursorFor(target: Target): CursorName {
    if (!target) return 'idle'
    if ('link' in target) return 'select'
    if ('node' in target && target.zone === 'key') return state?.playing ? 'play' : 'move'
    if ('legend' in target) {
      const id = state?.selected[0]
      const face = id === undefined ? undefined : scene.faceOf(id)
      if (target.legend.startsWith('port:')) return 'idle'
      if (!face || face.kind.info) return 'idle'
      return face.off.has(target.legend) ? 'disabled' : 'upDown'
    }
    const face = target.zone === undefined ? undefined : scene.faceOf(target.node)
    if (!face) return 'move'
    return face.kind.cursor(target.zone!, face.off) ?? 'disabled'
  }

  function setCursor(name: CursorName) {
    const css = cursorCss(name, themeOf(themed))
    if (element.dataset.cursor === name && element.style.cursor === css) return
    element.dataset.cursor = name
    element.style.cursor = css
  }

  /** Lights up what is under the pointer. What cannot be changed stays dark. */
  function light(target: Target) {
    const usable = target && !['idle', 'disabled'].includes(cursorFor(target))
    hud.hover(usable && 'legend' in target ? target.legend : undefined)
    if (!target || 'legend' in target) return scene.hover({})
    if ('link' in target) return scene.hover({ link: target.link })
    const face = target.zone === undefined ? undefined : scene.faceOf(target.node)
    const zone = face && face.kind.cursor(target.zone!, face.off) ? target.zone : undefined
    scene.hover({ node: target.node, zone })
  }

  // the DOM's events: a press on a node does not reach the view's own
  const place = ({ clientX, clientY }: PointerEvent) => {
    const box = app.canvas.getBoundingClientRect()
    return { x: clientX - box.left, y: clientY - box.top }
  }
  /** The legend is over all else. */
  const under = (event: PointerEvent): Target => {
    const at = place(event)
    const param = hud.entryAt(at)
    return param === undefined ? targetAt(view, scene, at, project) : { legend: param }
  }
  /** Takes where the pointer is. */
  const track = (event: PointerEvent) => {
    at = place(event)
  }
  app.canvas.addEventListener('pointermove', (event) => {
    track(event)
    // while a button is down the cursor is that of what started
    if (event.buttons) return
    const target = under(event)
    setCursor(state?.connectable && portNear(at!, isOutput) ? 'select' : cursorFor(target))
    light(target)
    pointOver(clickedCell(new Point(at!.x, at!.y)))
  })
  app.canvas.addEventListener('pointerleave', () => {
    light(undefined)
    pointOver(undefined)
  })
  // a press on an output starts a cable: from the window, before the view, the camera or
  // the node under the port can take the press
  const startWire = (event: PointerEvent) => {
    if (event.target !== app.canvas) return
    track(event)
    const from = event.button === 0 && state?.connectable ? portNear(at!, isOutput) : undefined
    if (!from) return
    event.stopImmediatePropagation()
    event.preventDefault()
    wiring = from
    targeted = undefined
  }
  addEventListener('pointerdown', startWire, { capture: true })
  const wireMove = (event: PointerEvent) => {
    if (wiring) track(event)
  }
  /** Where a cable that is let go ends: on an input, or on a node, which takes its sound input. */
  function wireEnd(event: PointerEvent) {
    const from = wiring && state?.graph.nodes.find((n) => n.id === wiring!.node)
    wiring = undefined
    if (!from) return
    track(event)
    const nodeOf = (id: string) => state?.graph.nodes.find((n) => n.id === id)
    let to = portNear(at!, (id, port) => {
      const node = nodeOf(id)
      return !!node && port.kind !== 'out' && fits(from, node, port.kind)
    })
    if (!to) {
      const id = nodeNear(at!)
      const node = id === undefined ? undefined : nodeOf(id)
      if (node && !state?.unwired?.[node.id] && fits(from, node, 'in'))
        to = { node: node.id, port: 'in:0' }
    }
    if (to)
      options.onconnect?.(
        from.id,
        to.node,
        to.port.startsWith('param:') ? to.port.slice(6) : undefined,
      )
  }
  addEventListener('pointermove', wireMove)
  addEventListener('pointerup', wireEnd)
  addEventListener('pointercancel', () => (wiring = undefined))
  app.canvas.addEventListener('pointerdown', (event) => {
    // only the left button does anything: the camera is turned from the panel
    if (event.button !== 0) return
    const target = under(event)
    setCursor(target && !('link' in target) ? cursorFor(target) : 'pan')
  })
  const letGo = (event: PointerEvent) => setCursor(cursorFor(under(event)))
  addEventListener('pointerup', letGo)
  setCursor('idle')

  return {
    update(next) {
      state = next
      sync()
    },
    live(nodes) {
      for (const [id, one] of Object.entries(nodes)) known.set(id, Object.keys(one.params))
      scene.live(nodes, state?.playing ?? false)
    },
    glow: (link) => scene.glow(link),
    locate(id) {
      const center = scene.centers.get(id)
      if (center) return project([center.x, center.y, center.z])
      for (const [link, points] of scene.paths())
        if (link === id) return project(points[Math.floor(points.length / 2)]!)
    },
    locatePort(node, port) {
      const at = scene.portAt(node, port)
      return at && project(at)
    },
    resetView: () => frame(),
    shiftFloor(by) {
      const ids = (state?.selected ?? []).filter((id) => scene.cells.has(id))
      if (!ids.length) return
      const floors = new Map(ids.map((id) => [id, scene.floorOf(id) + by]))
      // seen from above nodes do not overlap, whatever the floor; the nodes that move leave their cells
      const taken = new Set(scene.covered().map(cellKey))
      for (const id of ids)
        for (const h of cellsOf(scene.cells.get(id)!, scene.widthOf(id))) taken.delete(cellKey(h))
      const shift = nearestShift(
        ids.map((id) => ({
          anchor: scene.cells.get(id)!,
          width: scene.widthOf(id),
          taken,
        })),
        { q: 0, r: 0 },
        new Set(),
      )
      const cells = new Map(
        ids.map((id) => {
          const { q, r } = scene.cells.get(id)!
          return [id, { q: q + shift.q, r: r + shift.r }] as const
        }),
      )
      scene.settleAll(cells, floors)
      for (const [id, cell] of cells) {
        dropped.set(id, cell)
        droppedFloors.set(id, floors.get(id)!)
      }
      cover()
      outline()
      options.onmove?.(
        Object.fromEntries([...scene.cells].map(([id, cell]) => [id, written(id, cell)])),
      )
    },
    hit: (node, notes) => scene.hit(node, notes),
    heard: (node, notes) => scene.heard(node, notes),
    note: (node, note, on) => scene.note(node, note, on),
    cells: () => Object.fromEntries([...scene.cells].map(([id, cell]) => [id, written(id, cell)])),
    preview(cells) {
      if (!cells) {
        if (!previewed.size) return
        previewed.clear()
        // the saved cells and the dropped ones come back with a build
        built = ''
        sync()
        return
      }
      const moved = new Map<string, Hex>()
      for (const [id, [q, r]] of Object.entries(cells)) {
        if (!scene.cells.has(id)) continue
        const at = scene.cells.get(id)!
        if (at.q === q && at.r === r) continue
        moved.set(id, { q, r })
        previewed.set(id, { q, r })
      }
      if (!moved.size) return
      scene.settleAll(moved)
      cover()
      outline()
    },
    freeCells(relative) {
      const taken = new Set(scene.covered().map(cellKey))
      const start = pointed ?? { q: 0, r: 0 }
      const members = Object.values(relative).map(([q, r]) => ({ anchor: { q, r }, width: 1 }))
      // next to the cell that was clicked
      const by = nearestShift(members, { q: start.q + 1, r: start.r }, taken)
      return Object.fromEntries(
        Object.entries(relative).map(([id, [q, r]]) => [
          id,
          written('', { q: q + by.q, r: r + by.r }, currentFloor()),
        ]),
      )
    },
    pointAt(clientX, clientY) {
      const { x, y } = place({ clientX, clientY } as PointerEvent)
      const cell = clickedCell(new Point(x, y))
      if (cell) pointed = cell
    },
    floor: currentFloor,
    fits(cell, who) {
      const node = 'node' in who ? who.node : undefined
      const taken = new Set(scene.covered(node).map(cellKey))
      const width = 'node' in who ? scene.widthOf(who.node) : widthOf(who.type)
      return cellsOf({ q: cell[0], r: cell[1] }, width).every((h) => !taken.has(cellKey(h)))
    },
    freeCell(type, onFloor) {
      const width = widthOf(type)
      const taken = new Set(scene.covered().map(cellKey))
      const free = (at: Hex) => cellsOf(at, width).every((h) => !taken.has(cellKey(h)))
      // with nothing clicked yet: the first free cell to the right of all
      const start = pointed ?? { q: 0, r: 0 }
      for (let q = start.q; ; q++)
        if (free({ q, r: start.r }))
          return written('', { q, r: start.r }, onFloor ?? currentFloor())
    },
    annotations: () => named,
    locateEntry: (param) => hud.locate(param),
    get builds() {
      return builds
    },
    destroy() {
      removeEventListener('pointerup', letGo)
      removeEventListener('pointerdown', startWire, { capture: true })
      removeEventListener('pointermove', wireMove)
      removeEventListener('pointerup', wireEnd)
      removeEventListener('blur', letKeys)
      piano.cancel()
      element.style.cursor = ''
      delete element.dataset.cursor
      orbit?.destroy()
      panel.destroy()
      view.root.removeChild(floor.root, scene.root)
      floor.destroy()
      scene.destroy()
      app.destroy({ removeView: true }, { children: true })
    },
  }
}
