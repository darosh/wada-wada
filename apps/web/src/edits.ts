// What the app gives the views to change the code with.
import type { Edit } from '@wada-wada/graph'

/** What a view needs to change the code. */
export interface Editor {
  /** The text the graph was made from. */
  document: string
  /** Apply an edit. Resolves to `false` when it turns out it can't be made. */
  edit(edit: Edit): void | Promise<boolean>
  /** Try a value on what is playing and what plays next, while it is being chosen. */
  preview(node: string, param: string, value: number): void
}
