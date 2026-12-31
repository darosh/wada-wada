// What a type of node shows on its front, and what of it can be changed there.
import type { NodeLive } from '@wada-wada/graph'
import type { CursorName } from '../cursor.ts'
import type { Palette, Theme } from '../theme.ts'
import type { Shape } from './shape.ts'

/** Where the name of a value goes: its column, and its height in discs, y down. */
export interface Slot {
  side: 'left' | 'right'
  level: number
}

/** A value of a node, and the place that shows it, in discs, y down. */
export interface Anchor {
  param: string
  text: string
  x: number
  y: number
  slot: Slot
  /** The level line starts at the column, outside the node: the slant takes up the rest. */
  flat?: boolean
}

/** What a picture is drawn with, besides the values. */
export interface Look {
  theme: Theme
  /** The colours of the category of the node. */
  palette: Palette
  /** The values that cannot be changed. */
  off: ReadonlySet<string>
  /** The node is selected. */
  chosen: boolean
  /** Seconds that it has played, for a picture that moves. */
  time: number
  /** The zone under the pointer, which can be changed. */
  hover?: string
  /** For a wide node: from its middle to its end, in discs. */
  reach?: number
}

export interface NodeKind<V extends object = any> {
  /** The numbers and the strings of `V` that are written to the code. */
  params: readonly string[]
  props: readonly string[]
  /** The values that belong to what runs, not to the code: set on it while it runs, never written. */
  live?: readonly string[]
  /** Its parameters are those that `V` has, each by its name, and `params` is empty. */
  named?: boolean
  /** What it shows while the code does not run, for what has no values then. */
  idle?: V
  /** The picture changes while playing. */
  moves?: boolean
  /** The picture only tells: the names around it are of nothing to change. */
  info?: boolean
  /**
   * Nothing when not all of the values are known. `last` is what was shown before, for
   * what is only of the view.
   */
  read(live: NodeLive, last?: V): V | undefined
  /** A text across the middle of the node, for what it tells in words. Nothing: none. */
  say?(values: V): string | undefined
  /** Later shapes are on top. */
  shapes(values: V, look: Look): Shape[]
  /** `half` is the distance from the middle of a wide node to that of its end cells, in discs. */
  anchors(values: V, half?: number): Anchor[]
  /** What these values make no use of, which cannot be changed either. */
  unused?(values: V): string[]
  /** What is at a place of the disc. Nothing where the node is taken. */
  zoneAt(at: { x: number; y: number }, chosen: boolean): string | undefined
  /** What a press on a zone does, or nothing when all it changes is off. */
  cursor(zone: string, off: ReadonlySet<string>): CursorName | undefined
  /** The values after one of them was moved by this many pixels, up being positive. */
  step(param: string, from: V, pixels: number): V
  /** The values after a drag of a zone, `by` in pixels with y up. */
  drag(zone: string, from: V, by: { x: number; y: number }, off: ReadonlySet<string>): V
  /** The values after a click, `from` when it is off, or nothing for a zone that takes none. */
  click?(zone: string, from: V, off: ReadonlySet<string>): V | undefined
}
