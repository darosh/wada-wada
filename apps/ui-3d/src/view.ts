// The 3D view: the canvas, the camera and the pointer.
import type { NodeCell, NodeLive, Primitive } from '@wada-wada/graph'
import { Plane, Vector3, type Pointer3DEvent } from '@pixi/3d'
import { OrbitCamera } from '@pixi/3d/extras'
import { Point } from 'pixi.js'
import { CAMERA, FLOORS, MOTION, POINTER, PROJECTIONS, TILT } from './config.ts'
import { Glide } from './ease.ts'
import { createPanel } from './panel.ts'
import { nearFor } from './depth.ts'
import { cursorCss, type CursorName } from './cursor.ts'
import { cursorFor } from './target-cursor.ts'
import { keepCamera, putBack, type KeptCamera } from './kept-camera.ts'
import { techSync } from './tech-sync.ts'
import { isOutput, litGroupsOf, projectionFor, signature, slopeOf } from './view-math.ts'
import { startApp } from './view-app.ts'
import { gateRender, waking } from './render-gate.ts'
import { createLabels, type Corner } from './view-labels.ts'
import {
  nodeNear as nodeNearBy,
  offersOf,
  portNear as portNearBy,
  retargeted,
  type PortWanted,
} from './near.ts'
import { createDrag } from './drag.ts'
import { Floor } from './floor.ts'
import { groupsOf } from './group.ts'
import { cellKey, fromWorld, type Hex } from './hex.ts'
import { cellsOf, nearestShift, widthOf } from './footprint.ts'
import { fits } from './connect.ts'
import { boundsOf } from './frame-bounds.ts'
import { createHud } from './hud.ts'
import { onButton } from './nodes/clip.ts'
import { createKnob, discOf } from './knob.ts'
import type { ViewState } from './hud-text.ts'
import { createPiano } from './piano.ts'
import { linkAt } from './pick.ts'
import { Scene } from './scene.ts'
import { techCursor, techHover, techNode } from './tech/cursor.ts'
import { TechScene } from './tech/scene.ts'
import { createTechEdit } from './tech/edit.ts'
import { techPortNear } from './tech/near.ts'
import type { ViewScene } from './view-scene.ts'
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

export async function createView(
  element: HTMLElement,
  options: {
    onselect: (id: string | undefined, add: boolean) => void
    /** The user dropped a node: the cell of every node. */
    onmove?: (cells: Record<string, NodeCell>) => void
    /** The boxes are being laid out, which takes a moment: shows it, and stops showing it. */
    onbuilding?: (on: boolean) => void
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
  const { app, view } = await startApp(element, first)
  const scene = new Scene(app.renderer, first)
  const tech = new TechScene(app.renderer, first)
  /**
   * The technical boxes are shown in place of the honeycomb. The honeycomb is still built, as
   * what writes cells, floors and new places asks it.
   */
  let technical = false
  const seen = (): ViewScene => (technical ? tech : scene)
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
  /** The camera is to be framed as soon as the boxes that it looks at are there. */
  let unframed = false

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
    unframed = false
    const { x, y, width, height, pad } = boundsOf(seen(), CAMERA.margin)
    const slope = Math.tan((CAMERA.fov * Math.PI) / 360)
    const aspect = app.screen.width / app.screen.height || 1
    const distance = Math.max(
      CAMERA.minFrame,
      (height / 2 + pad) / slope,
      (width / 2 + pad) / (slope * aspect),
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
        (height / 2 + pad) * aspect,
        width / 2 + pad,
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
  let [built, builds] = ['', 0]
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
      if (shown !== undefined) {
        dropped.clear()
        droppedFloors.clear()
        previewed.clear()
        hidden.clear()
        scene.forget()
        built = ''
        boxes.forget()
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
    tech.setTheme(theme)
    floor.setTheme(theme)
    panel.setTheme(theme)
    hud.setTheme(theme)
    app.renderer.background.color = theme.background
    view.environment = { skyColor: theme.sky, groundColor: theme.ground, intensity: 0.9 }
    built = ''
    boxes.forget()
  }

  /** The outlines around the cells of nodes made in one function. */
  function outline() {
    if (!state) return
    floor.group(
      technical
        ? []
        : litGroups(state)
            .filter(({ floor: n }) => !hidden.has(n))
            .map(({ cells, chosen, z }) => ({ cells, chosen, z })),
    )
  }
  const litGroups = (now: ViewState) => litGroupsOf(scene, now, overCell, currentFloor())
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
    if (technical && boxes.pending) return
    const shrunk = now.graph.nodes.length < count
    if (changed) count = now.graph.nodes.length
    if (framed !== now.document) cameras.clear()
    if (
      now.graph.nodes.length &&
      ((unframed && seen().centers.size > 0) ||
        framed !== now.document ||
        (changed && !shrunk && untouched()))
    ) {
      frame()
      framed = now.document
    }
  }

  /** Where the camera was in each of the views: they are of different sizes. */
  const cameras = new Map<boolean, KeptCamera>()

  /** Keeps the camera of the view that is left, and puts back that of the one that comes. */
  function swapCamera(on: boolean) {
    if (orbit) cameras.set(technical, keepCamera(view.camera, orbit.target, reach, placed))
    const kept = cameras.get(on)
    unframed = !kept || !orbit
    if (unframed) return
    reach = kept!.reach
    putBack(kept!, view.camera, orbit!.target, placed)
    aimCamera()
  }

  /** Shows the boxes in place of the honeycomb, or the other way. */
  function swap(on: boolean) {
    if (on === technical) return
    swapCamera(on)
    view.root.removeChild(on ? scene.root : tech.root)
    view.root.addChild(on ? tech.root : scene.root)
    technical = on
    drag.cancel()
    knob.cancel()
    techEdit.cancel()
    piano.cancel()
    wiring = undefined
    // what the honeycomb wrote on the screen goes, and comes back by itself
    hud.annotate([])
    hud.tags([])
    light(undefined)
  }

  /** What the boxes are told besides the graph. */
  const boxes = techSync(tech, {
    state: () => state,
    shown: () => technical,
    pins,
    floorPins,
    wake: () => (sync(), wake()),
    waiting: (on) => options.onbuilding?.(on),
  })

  /** Brings the scene up to date with the last state. */
  function sync() {
    if (!state) return
    forgetOutdated(state)
    paint(state.theme ?? 'neon')
    swap(state.technical ?? false)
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
    // nothing is built while a node is in the hand: it waits for the drop
    if (!drag.busy) boxes.sync(state)
    floor.show(!technical && (state.grid ?? false))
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
    tech.setHidden(hidden)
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
  const techEdit = createTechEdit(
    view,
    tech,
    {
      preview: (node, param, value) => options.onpreview?.(node, param, value),
      edit: (node, param, value) => options.onedit?.(node, param, value),
    },
    (at) => project(at),
  )
  tech.onpress = (id, event) => {
    techEdit.press(id, event)
  }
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
  const labels = createLabels({
    view,
    scene,
    hud,
    state: () => state,
    project: (at) => project(at),
    hidden,
    litGroups: (now) => litGroups(now),
  })

  /** The parameters that each node has now, besides those of its picture. */
  const known = new Map<string, string[]>()
  /** A cable is being drawn from the output of a node. */
  let wiring: { node: string; port: string } | undefined
  /** The node that a cable being drawn is over, or was just over. */
  let targeted: string | undefined
  /** The last place of the pointer on the canvas. */
  let at: { x: number; y: number } | undefined

  const near = () => ({ view, scene, project: (at: Vec3) => project(at) })
  const nodeNear = (place: Corner) =>
    technical ? tech.nodeAt(place, project, view.camera.position) : nodeNearBy(near(), place)
  const portNear = (place: Corner, wanted: PortWanted) =>
    technical
      ? techPortNear(tech, state, place, wanted, project)
      : portNearBy(near(), state, place, wanted)

  /** The parameters that nothing is connected to, for the nodes that a cable could go to or that the pointer is on. */
  function offers() {
    // only while a cable is drawn, and only for the node that the pointer is over
    if (!state?.connectable || !wiring) return new Map<string, string[]>()
    targeted = retargeted(near(), targeted, at)
    return offersOf(state, wiring.node, targeted, known)
  }

  /** The names over the honeycomb, or while a cable is drawn in the boxes every point that it could take. */
  function overlays(offered: ReadonlyMap<string, readonly string[]>) {
    tech.setConnecting(technical && wiring !== undefined)
    if (technical) return tech.setGridScale(tech.pixelsPerRow(project))
    labels.names(offered)
    labels.tags()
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
    const hovered = seen().hoveredNode
    panel.hover(hovered === undefined ? undefined : seen().floorOf(hovered))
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
    seen().orient(view.camera.quaternion)
    let nearest = Infinity
    for (const center of seen().centers.values()) {
      const { x, y, z } = view.camera.position
      nearest = Math.min(nearest, Math.hypot(center.x - x, center.y - y, center.z - z))
    }
    view.camera.near = nearFor(nearest)
    seen().tick(ticker.deltaMS, state?.playing ?? false)
    const offered = offers()
    scene.setOffers(offered)
    overlays(offered)
    // the cable that is being drawn, from its output to the pointer
    const start = wiring && seen().portAt(wiring.node, wiring.port)
    const from = start && project(start)
    hud.cable(from && at ? { from, to: at } : undefined)
  })

  // the picture is drawn at once while the camera or a glide moves, something plays or is asked
  const wake = gateRender(app, seen, {
    camera: view.camera,
    glides: [tilt, floorZ, yaw],
    busy: () => state?.playing ?? false,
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
    const id = seen().idOf(event.target3D)
    // a press on a ball stays with the ball, so `down` is of an earlier one
    if (id !== undefined) return drag.dragged ? false : id
    if (down && Math.hypot(event.global.x - down.x, event.global.y - down.y) > POINTER.slack)
      return false
    return linkAt(event.global, seen().paths(), project)
  }
  /** A tap on a clip while playing: only its button counts, not the rest of the ball, which is to drag. */
  function clipTapped(id: string, global: Point) {
    if (technical || state?.graph.nodes.find((n) => n.id === id)?.type !== 'Clip') return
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
    if (event.button !== 0 || knob.dragged || techEdit.dragged || piano.played) return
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
  function setCursor(name: CursorName) {
    const css = cursorCss(name, themeOf(themed))
    if (element.dataset.cursor === name && element.style.cursor === css) return
    element.dataset.cursor = name
    element.style.cursor = css
  }

  /** The cursor over a target: the boxes only select. */
  const cursorOf = (target: Target): CursorName =>
    technical
      ? techCursor(tech, target)
      : cursorFor(target, state?.playing, scene, state?.selected[0])

  /** Lights up what is under the pointer. What cannot be changed stays dark. */
  function light(target: Target) {
    if (technical) return tech.hover(techHover(target))
    const usable = target && !['idle', 'disabled'].includes(cursorOf(target))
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
    if (param !== undefined) return { legend: param }
    if (!technical) return targetAt(view, scene, at, project)
    const node = tech.nodeAt(at, project, view.camera.position)
    return node === undefined ? undefined : { node, zone: tech.rowAt(node, at, project) }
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
    const out = state?.connectable ? portNear(at!, isOutput) : undefined
    if (technical && state?.connectable) tech.reach(out?.node ?? techNode(target))
    setCursor(out ? 'select' : cursorOf(target))
    light(target)
    pointOver(clickedCell(new Point(at!.x, at!.y)))
  })
  app.canvas.addEventListener('pointerleave', () => {
    tech.reach(undefined)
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
      return !!node && port.kind !== 'out' && !port.tip && fits(from, node, port.kind)
    })
    if (!to) {
      const id = nodeNear(at!)
      const node = id === undefined ? undefined : nodeOf(id)
      // a tip is not written in the code, so it can be about what no code can wire
      const wirable = from.type === 'Tip' || !state?.unwired?.[id!]
      if (node && wirable && fits(from, node, 'in')) to = { node: node.id, port: 'in:0' }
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
    setCursor(target && !('link' in target) ? cursorOf(target) : 'pan')
  })
  const letGo = (event: PointerEvent) => setCursor(cursorOf(under(event)))
  addEventListener('pointerup', letGo)
  setCursor('idle')

  const api: View = {
    update(next) {
      state = next
      sync()
    },
    live(nodes) {
      for (const [id, one] of Object.entries(nodes)) known.set(id, Object.keys(one.params))
      scene.live(nodes, state?.playing ?? false)
      tech.live(nodes, state?.playing ?? false)
    },
    glow: (link) => seen().glow(link),
    locate(id) {
      const center = seen().centers.get(id)
      if (center) return project([center.x, center.y, center.z])
      for (const [link, points] of seen().paths())
        if (link === id) return project(points[Math.floor(points.length / 2)]!)
    },
    locatePort(node, port) {
      const at = seen().portAt(node, port)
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
    annotations: labels.named,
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
      view.root.removeChild(floor.root, scene.root, tech.root)
      floor.destroy()
      scene.destroy()
      tech.destroy()
      app.destroy({ removeView: true }, { children: true })
    },
  }
  return waking(api, 'update glow resetView shiftFloor hit heard note preview pointAt', wake)
}
