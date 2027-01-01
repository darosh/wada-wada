// The interface of the 3D view, for what is outside it.
import type { NodeCell, NodeLive } from '@wada-wada/graph'
import type { Frame } from './frame-watch.ts'
import type { Pose } from './shots.ts'
import type { ViewState } from './hud-text.ts'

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
  /**
   * Begins a render of the picture: the shape as `setShape` takes it, with `fps`, and the frames are made by hand (`renderFrame`)
   * and not by the browser. What is built or routed in time slices is done at once, and the time of a frame is the frame's.
   * Resolves when everything is built and settled.
   */
  beginRender(shape: { width: number; height: number }, fps: number): Promise<void>
  /** Makes the next frame of a render (its time is the number of the frame over the rate), and gives the canvas that it is drawn in. */
  renderFrame(): HTMLCanvasElement
  /** Ends the render: the view draws by itself again, in the window. */
  endRender(): void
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
  /** The camera turns a step about what it looks at, to the right (1) or the left (-1), as the arrows do. */
  turn(by: 1 | -1): void
  /** The camera comes closer (1) or goes further (-1) by a step. */
  dolly(by: 1 | -1): void
  /** Brings a node into sight: the camera goes to its floor, and pans to it if it is not well in the picture. The distance and the angles stay. */
  reveal(id: string): void
  /** The camera goes a step along the screen (right 1, left -1) and along the floor (away 1, toward -1). */
  pan(right: -1 | 0 | 1, up: -1 | 0 | 1): void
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
