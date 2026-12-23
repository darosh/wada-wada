// What the view needs of a scene, whichever of the two it is: the honeycomb of discs or the
// technical boxes. Anything about cells stays on `Scene`, as the technical view has none.
import type { Container3D } from '@pixi/3d'
import type { Graph, NodeLive } from '@wada-wada/graph'
import type { Extent } from './frame-bounds.ts'
import type { Hex } from './hex.ts'
import type { ViewState } from './hud-text.ts'
import type { Vec3 } from './line.ts'
import type { Port } from './ports.ts'
import type { Theme } from './theme.ts'

export interface ViewScene {
  readonly root: Container3D
  /** The middle of each node, in the world. */
  readonly centers: ReadonlyMap<string, { x: number; y: number; z: number }>
  /** The world rectangle to frame, when the nodes are more than their middles. */
  readonly extent?: Extent
  build(graph: Graph, pins: ReadonlyMap<string, Hex>, floors?: ReadonlyMap<string, number>): void
  setTheme(theme: Theme): void
  setLocked(locked: Record<string, readonly string[]>): void
  setHidden(floors: ReadonlySet<number>): void
  setLabels(named: Record<string, string>): void
  setFacingPorts(facing: boolean): void
  setOffers(offers: ReadonlyMap<string, readonly string[]>): void
  show(selected: readonly string[], wireframe: boolean, balls: boolean): void
  mark(state: Pick<ViewState, 'muted' | 'bypassed' | 'silenced' | 'soloed' | 'closed'>): void
  live(nodes: Record<string, NodeLive>, playing: boolean): void
  tick(ms: number, playing: boolean): void
  /** Whether something goes on that changes it by itself, slow enough to be drawn less often. */
  busy(): boolean
  /** Counts what changed how it looks that no input tells of. */
  readonly changes: number
  orient(quaternion: { x: number; y: number; z: number; w: number }): void
  floorOf(id: string): number
  zOf(floor: number): number
  get hoveredNode(): string | undefined
  hover(next: { node?: string; zone?: string; link?: string }): void
  idOf(target: unknown): string | undefined
  isChosen(id: string): boolean
  glow(link: string): number | undefined
  /** The points along each link, as drawn. */
  paths(): Iterable<[string, Vec3[]]>
  portsOf(id: string): readonly Pick<Port, 'id' | 'kind' | 'connected' | 'tip'>[]
  portAt(id: string, port: string): Vec3 | undefined
  hit(id: string, notes?: number | readonly number[]): void
  heard(id: string, notes: readonly number[]): void
  setValues(id: string, values: object): void
  hold(id?: string): void
  refreshMidi(graph: Graph): void
  forget(): void
  destroy(): void
  onpress?: (id: string, event: import('@pixi/3d').Pointer3DEvent) => void
}
