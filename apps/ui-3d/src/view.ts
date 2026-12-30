// The 3D view: the canvas, the camera and the pointer.
import type { NodeCell, NodeLive, Primitive } from '@wada-wada/graph'
import { Plane, Vector3, type Pointer3DEvent } from '@pixi/3d'
import { OrbitCamera } from '@pixi/3d/extras'
import { Point, Ticker, UPDATE_PRIORITY } from 'pixi.js'
import { CAMERA, FLOORS, MOTION, POINTER, TILT } from './config.ts'
import { Glide } from './ease.ts'
import { dollyFor, lensFor, nextTilt } from './camera-math.ts'
import { createFilm, type Film } from './film.ts'
import { cameraInput } from './camera-input.ts'
import type { Pose } from './shots.ts'
import { createPanel } from './panel.ts'
import { nearFor } from './depth.ts'
import { cursorCss, type CursorName } from './cursor.ts'
import { cursorFor } from './target-cursor.ts'
import { keepCamera, putBack, type KeptCamera } from './kept-camera.ts'
import { techSync } from './tech-sync.ts'
import { inletOf, isOutput, litGroupsOf, sayPorts, signature } from './view-math.ts'
import { startApp } from './view-app.ts'
import type { Frame } from './frame-watch.ts'
import { createFrameGraph } from './frame-graph.ts'
import { Flight } from './flight.ts'
import { Gimbal } from './gimbal.ts'
import { watchFrames } from './frame-watch.ts'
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
import { saysText } from './nodes/tip.ts'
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
  /**
   * Gives the view a shape, to record it: the element that holds it takes the aspect ratio of the
   * size and fits in the window (centred, as large as it goes), and the canvas has the pixels of the
   * size. None takes it back to the window. Pointer and camera go on as they are: the box is the view.
   */
  setShape(shape: { width: number; height: number; fps?: number } | undefined): void
  /** Calls back after each frame that is drawn, for a picture that is recorded to take exactly those. Gives the way to stop. */
  afterDraw(call: (frame: Frame) => void): () => void
  /** The graph of the frames is drawn in the picture: for a recording that is looked at for how it was drawn. */
  diagnose(on: boolean): void
  /** Where the camera is, or none before the view is framed. */
  pose(): Pose | undefined
  /** Puts the camera at a pose at once, with no glide. Nothing before the view is framed. */
  putAt(pose: Pose): void
  /**
   * The camera flies to a pose in `ms` (the time of the scene), from where it is, and the autopilot is
   * held off. Another flight asked for on the way adds a pose to the path: the camera does not stop at
   * the poses between (`flight.ts`), and comes to rest at the last. `putAt` ends the flight.
   */
  flyTo(pose: Pose, ms: number): void
  /** Whether the autopilot is filming, for tests. */
  autopiloting(): boolean
  /** Moves the selected nodes up or down by floors, to the same cells or else the nearest that fit them all. */
  shiftFloor(by: number): void
  /** The camera goes to the next tilt of the panel, towards along the floor (1) or from above (-1). */
  stepTilt(by: 1 | -1): void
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
    /** The edges are smoothed; it cannot change later. Default on. */
    antialias?: boolean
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
    onconnect?: (
      from: string,
      to: string,
      param?: string,
      /** The ports of the cable, which tell notes from sound. */
      ports?: { from?: string; to?: string },
    ) => void
    /** A key of a keyboard went down while playing, as a MIDI note, and came up. */
    onplay?: (node: string, note: number) => void
    onrelease?: (node: string, note: number) => void
    /** A clip was clicked while the code runs, to start or stop it. */
    onclip?: (node: string) => void
    /** The button of a transport was pressed: to play it, or to stop it. */
    ontransport?: (node: string) => void
    /** A node was clicked on its disc, not around it, where it is selected. */
    onopen?: (node: string) => void
  },
): Promise<View> {
  let themed: ThemeName = 'neon'
  const first = themeOf(themed)
  const { app, view } = await startApp(element, first, options.antialias)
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
  view.camera.mode = 'perspective'
  view.camera.fov = CAMERA.topFov

  let orbit: OrbitCamera | undefined
  /** The tilt of the camera in degrees, and the height of what it looks at: the floor that it is on. */
  const tilt = new Glide(0)
  const floorZ = new Glide(0)
  const arrowZ = () => floorZ.value
  const currentFloor = () => Math.round(arrowZ() / FLOORS.gap)
  /** The floors that are not seen. */
  const hidden = new Set<number>()
  /** How far the camera is from what it looks at, and the farthest that it goes. */
  const reach = { value: CAMERA.minFrame, max: Infinity }
  /** How far the view is turned about the vertical. */
  const yaw = new Glide(0)
  /** Where the camera was put. It is still there until the user moves it. */
  const placed = new Vector3()
  /** The camera is to be framed as soon as the boxes that it looks at are there. */
  let unframed = false

  /** The field of view that the tilt has now, and how many times further away the camera is than `reach` says for it. */
  const lensNow = () =>
    lensFor(tilt.value, {
      flat: CAMERA.topFov,
      full: CAMERA.fov,
      until: CAMERA.fovUntil,
      curve: CAMERA.fovCurve,
    })
  const dolly = () => dollyFor(lensNow(), CAMERA.fov)

  /** Puts the camera where the tilt and the floor say, looking at the point that the orbit has. */
  function aimCamera(turn = true) {
    if (!orbit) return
    const { target } = orbit
    target.z = floorZ.value
    const angle = (Math.min(tilt.value, TILT.limit) * Math.PI) / 180
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
    const turned = (yaw.value * Math.PI) / 180
    const [ys, yc] = [Math.sin(turned), Math.cos(turned)]
    const away = reach.value * dolly()
    view.camera.fov = lensNow()
    // from above (tilt 0) to along the floor (90), turned about the vertical by the yaw
    view.camera.position.set(
      target.x + away * sin * ys,
      target.y - away * sin * yc,
      target.z + away * cos,
    )
    if (turn) view.camera.lookAt(target, { x: -cos * ys, y: cos * yc, z: sin })
  }

  /** The middle of all nodes, and how far away the camera shows them all. */
  function framing(aspect = app.screen.width / app.screen.height || 1) {
    const { x, y, width, height, pad } = boundsOf(seen(), CAMERA.margin)
    const slope = Math.tan((CAMERA.fov * Math.PI) / 360)
    const distance = Math.max(
      CAMERA.minFrame,
      (height / 2 + pad) / slope,
      (width / 2 + pad) / (slope * aspect),
    )
    return { x, y, distance }
  }

  /** Where the camera is now, none before it is framed. */
  const poseNow = (): Pose | undefined =>
    orbit && {
      x: orbit.target.x,
      y: orbit.target.y,
      z: floorZ.value,
      reach: reach.value,
      tilt: tilt.value,
      yaw: yaw.value,
    }

  /** Follows the hand at the camera (pan, wheel). */
  const gimbal = new Gimbal(() => (shape ? CAMERA.gimbal : 0))

  /** Puts the camera at a pose: where it looks, the floor, the tilt, the turn and the distance. */
  function putAt(pose: Pose) {
    if (!orbit) return
    gimbal.drop()
    orbit.target.x = pose.x
    orbit.target.y = pose.y
    floorZ.jump(pose.z)
    tilt.jump(pose.tilt)
    yaw.jump(pose.yaw)
    reach.value = pose.reach
  }

  /** The film, which is made below, where what it needs is. */
  let film: Film | undefined

  /** Looks straight at the xy plane, with all nodes in sight. */
  function frame(byUser = true) {
    unframed = false
    // the framing that follows a run is not the user at the camera: the autopilot need not wait after it
    film?.end(byUser)
    gimbal.drop()
    const { x, y, distance } = framing()
    // the orbit rewrites the camera from its own state: a new one starts from here
    orbit?.destroy()
    placed.set(x, y, distance)
    reach.value = distance
    reach.max = distance * CAMERA.farthest
    orbit = new OrbitCamera({
      view,
      target: { x, y, z: floorZ.value },
      // the floors lie in the xy plane: the camera turns about the x axis, from above to along it
      up: { x: 0, y: 0, z: 1 },
      minDistance: CAMERA.minDistance,
      maxDistance: Infinity,
      // updated below, before the ports are turned to the camera
      autoUpdate: false,
      screenSpacePanning: false,
      // the wheel is read here: see `zoomAt`
      enableZoom: false,
      // the panel turns the camera, and a press on the background pans it: see `panBy`
      enableRotate: false,
      enablePan: false,
      mouseButtons: { left: 'none', right: 'none' },
      touches: { one: 'none', two: 'zoom-pan' },
    })
    aimCamera()
  }
  frame(false)

  cameraInput({
    view,
    canvas: app.canvas,
    scene,
    target: () => orbit?.target,
    floorZ,
    tilt,
    yaw,
    reach,
    dolly,
    lens: lensNow,
    gimbal,
    currentFloor,
    steer: () => film?.adopt(),
    wake: () => wake(),
  })
  const untouched = () =>
    !!orbit &&
    Math.hypot(orbit.target.x - placed.x, orbit.target.y - placed.y) < 1e-3 &&
    Math.abs(reach.value - placed.z) < 1e-3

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
      frame(false)
      framed = now.document
    }
  }

  /** Where the camera was in each of the views: they are of different sizes. */
  const cameras = new Map<boolean, KeptCamera>()

  /** Keeps the camera of the view that is left, and puts back that of the one that comes. */
  function swapCamera(on: boolean) {
    if (orbit) cameras.set(technical, keepCamera(orbit.target, reach.value, placed))
    const kept = cameras.get(on)
    unframed = !kept || !orbit
    if (unframed) return
    reach.value = kept!.reach
    putBack(kept!, orbit!.target, placed)
    aimCamera()
  }

  /** Shows the boxes in place of the honeycomb, or the other way. */
  function swap(on: boolean) {
    if (on === technical) return
    film?.end(false)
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
    hud.tether()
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
    if (technical) tech.refreshMidi(state.graph)
    scene.setLocked(state.locked ?? {})
    scene.show(
      state.selected,
      state.wireframe ?? false,
      state.balls ?? false,
      state.flowFx ?? false,
    )
    scene.setLabels(state.labels ? (state.classLabels ?? {}) : {})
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
  film = createFilm({
    canvas: app.canvas,
    screen: () => app.screen,
    state: () => state,
    seen,
    hidden,
    framing,
    pose: poseNow,
    putAt,
    select: (id) => options.onselect(id, false),
  })

  /** The tilt goes where it is asked: with a gimbal while recording, else in the time of `MOTION.tilt`. */
  const steerTilt = (degrees: number) =>
    shape ? tilt.follow(degrees, CAMERA.gimbal) : tilt.to(degrees, MOTION.tilt)

  const panel = createPanel(element, {
    tilt: (degrees) => {
      film?.adopt()
      steerTilt(degrees)
    },
    floor: (n) => {
      film?.adopt()
      floorZ.to(scene.zOf(n), MOTION.floor)
    },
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
    button: (node) => {
      const type = state?.graph.nodes.find((n) => n.id === node)?.type
      if (!state?.playing || technical) return
      if (type === 'Clip') options.onclip?.(node)
      else if (type === 'Transport') options.ontransport?.(node)
    },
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
    origin: () => app.canvas.getBoundingClientRect(),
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
    if (technical) return tech.setGridScale(tech.pixelsPerRow(project, floorZ.value))
    labels.names(offered)
    labels.tags()
  }

  /** A flight that is asked for: the path through the poses, and how long it has gone. */
  let flight: { path: Flight; age: number } | undefined
  /** Goes on with the flight, `ms` of the scene on. The autopilot is held off, so that it does not take over in the middle. */
  const fly = (ms: number) => {
    if (!flight) return
    film?.adopt()
    flight.age += ms
    putAt(flight.path.at(flight.age))
    if (flight.age >= flight.path.ms) flight = undefined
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
    graph.layout(app.screen.height)
    tilt.tick(ticker.deltaMS)
    floorZ.tick(ticker.deltaMS)
    fly(ticker.deltaMS)
    film?.tick(ticker.deltaMS)
    // the autopilot or a flight has the camera: what the hand asked for is no more
    if (film?.filming() || flight) gimbal.drop()
    else if (orbit && gimbal.moving) {
      const at = { x: orbit.target.x, y: orbit.target.y, reach: reach.value }
      gimbal.tick(ticker.deltaMS, at)
      orbit.target.x = at.x
      orbit.target.y = at.y
      reach.value = at.reach
    }
    panel.tilt(tilt.value)
    panel.height(arrowZ() / FLOORS.gap)
    const hovered = seen().hoveredNode
    panel.hover(hovered === undefined ? undefined : seen().floorOf(hovered))
    if (currentFloor() !== listed) refreshPanel()
    yaw.tick(ticker.deltaMS)
    aimCamera(false)
    // returns whether the camera moved
    orbit?.update(ticker)
    view.camera.far = Math.max(1000, reach.value * dolly() * 3)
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
  const frames = watchFrames(app)
  const wake = gateRender(app, seen, {
    camera: view.camera,
    glides: [tilt, floorZ, yaw],
    busy: () => (state?.playing ?? false) || film?.busy() || gimbal.moving,
    recorded: () => !!shape,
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
  /** A click on the disc of a node opens it, and none on the selection area around it does. */
  function openTapped(id: string, event: Pointer3DEvent) {
    if (event.shiftKey || technical) return
    const disc = discOf(view, scene, id)
    if (!disc) return
    const { x, y } = event.global
    if (Math.hypot(x - disc.middle.x, y - disc.middle.y) <= disc.radius) options.onopen?.(id)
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
    if (id !== undefined) openTapped(id, event)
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
    const zone =
      face && face.kind.cursor(target.zone!, face.off) && cursorOf(target) !== 'disabled'
        ? target.zone
        : undefined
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
    const fromPort = wiring?.port
    wiring = undefined
    if (!from) return
    track(event)
    const nodeOf = (id: string) => state?.graph.nodes.find((n) => n.id === id)
    let to = portNear(at!, (id, port) => {
      const node = nodeOf(id)
      return (
        !!node &&
        port.kind !== 'out' &&
        !port.tip &&
        fits(from, node, port.kind, { from: fromPort, to: port.id })
      )
    })
    if (!to) {
      const id = nodeNear(at!)
      const node = id === undefined ? undefined : nodeOf(id)
      // a tip is not written in the code, so it can be about what no code can wire
      const wirable = saysText(from.type) || !state?.unwired?.[id!]
      if (node && wirable && fits(from, node, 'in', { from: fromPort }))
        to = { node: node.id, port: inletOf(fromPort) }
    }
    if (to)
      options.onconnect?.(
        from.id,
        to.node,
        to.port.startsWith('param:') ? to.port.slice(6) : undefined,
        // only a cable of notes says its ports: the others are of sound
        ...(sayPorts(fromPort, to.port) ? [{ from: fromPort, to: to.port }] : []),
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

  /** The time between the frames of a recorded picture, in ms. */
  const frameMs = () => 1000 / (shape?.fps ?? 30)
  // the time of a recorded picture goes by its frames: each is one frame of the video later than the
  // one before, as the screen was late or early. This runs before all that moves by `deltaMS`.
  app.ticker.add(
    (ticker) => {
      if (!shape) return
      // as many frames of the video as there were between this one and the one before: the time of the
      // scene is the time that goes by, in whole frames, and the sound is of that time
      ticker.deltaMS = Math.max(1, Math.round(ticker.elapsedMS / frameMs())) * frameMs()
      ticker.deltaTime = ticker.deltaMS * Ticker.targetFPMS
    },
    undefined,
    UPDATE_PRIORITY.INTERACTION,
  )
  // The frames of a recorded picture are drawn on a schedule of their own: one is due every
  // 33.3 ms from the one before, and the first refresh of the screen that is at it, or just short of
  // it, draws it. The limit of the ticker (`maxFPS`) cannot do it: it counts from a frame that was
  // drawn late, and so draws one early after, and the frames come 17 ms and 50 ms apart, in turns.
  let due = 0
  const update = app.ticker.update.bind(app.ticker)
  app.ticker.update = (time = performance.now()) => {
    if (shape) {
      if (time + 4 < due) return
      // on its schedule: the next is a frame after this one is due; the first, or one that fell behind, starts it again
      due = due && time - due < frameMs() ? due + frameMs() : time + frameMs()
    } else due = 0
    update(time)
  }
  const graph = createFrameGraph(
    frames,
    () =>
      `${state?.playing ? 'playing' : 'stopped'}  nodes ${scene.cells.size}  selected ${state?.selected.length ?? 0}${film?.busy() ? '  film' : ''}`,
    frameMs,
    poseNow,
  )
  app.stage.addChild(graph.root)
  const baseResolution = app.renderer.resolution
  let shape: { width: number; height: number; fps?: number } | undefined
  /** Fits the box of the shape in the window, as large as it goes: it touches the window on one side at least. */
  const fitShape = () => {
    const { style } = element
    if (!shape) {
      style.inset = style.left = style.top = style.width = style.height = ''
      app.renderer.resize(element.clientWidth, element.clientHeight, baseResolution)
      return
    }
    const fit = Math.min(innerWidth / shape.width, innerHeight / shape.height)
    // the width in whole pixels, and the height to the pixels of the shape, so the file is of its size
    const width = Math.floor(shape.width * fit)
    const height = (shape.height * width) / shape.width
    Object.assign(style, {
      inset: 'auto',
      left: `${Math.floor((innerWidth - width) / 2)}px`,
      top: `${Math.floor((innerHeight - height) / 2)}px`,
      width: `${width}px`,
      height: `${height}px`,
    })
    // the pixels of the size, on the box: the logical size stays the CSS size, as the pointer expects
    app.renderer.resize(width, height, shape.width / width)
  }
  const api: View = {
    diagnose: (on) => graph.show(on),
    afterDraw: frames,
    setShape(next) {
      if (!next && !shape) return
      if (!shape) addEventListener('resize', fitShape)
      shape = next
      panel.pin(!!next)
      // a picture that is recorded is drawn at its rate: the gate of the drawing sees to it
      if (!next) removeEventListener('resize', fitShape)
      fitShape()
    },
    update(next) {
      state = next
      sync()
    },
    live(nodes) {
      film?.live(nodes)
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
    pose: poseNow,
    putAt(pose) {
      flight = undefined
      putAt(pose)
    },
    flyTo(pose, ms) {
      const from = poseNow()
      if (!from) return
      const rest = { x: 0, y: 0, z: 0, reach: 0, tilt: 0, yaw: 0 }
      if (!flight) {
        flight = { path: new Flight(from, rest, rest, [{ pose, ms }]), age: 0 }
        return
      }
      // one more pose on the way: the path goes on from where the camera is, as it moves, through the
      // poses that are left, and then to this one
      const { path, age } = flight
      const { speed, push } = path.rates(age)
      let end = 0
      const left = path.stops.flatMap((stop) => {
        end += stop.ms
        return end > age ? [{ pose: stop.pose, ms: Math.min(stop.ms, end - age) }] : []
      })
      flight = { path: new Flight(path.at(age), speed, push, [...left, { pose, ms }]), age: 0 }
    },
    autopiloting: () => film?.filming() ?? false,
    stepTilt(by) {
      film?.adopt()
      steerTilt(nextTilt(tilt.target, by))
    },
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
      removeEventListener('resize', fitShape)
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
      graph.destroy()
      view.root.removeChild(floor.root, scene.root, tech.root)
      floor.destroy()
      scene.destroy()
      tech.destroy()
      app.destroy({ removeView: true }, { children: true })
    },
  }
  return waking(
    api,
    'update glow resetView shiftFloor stepTilt hit heard note preview pointAt setShape',
    wake,
  )
}
