/** One line of the menu. */
export type MenuItem =
  | {
      kind: 'check'
      label: string
      hint?: string
      checked: boolean
      disabled?: boolean
      run: () => void
    }
  /** Closes the menu when done, unless `keep`: to do the same to several lines. */
  | {
      kind: 'action'
      label: string
      hint?: string
      disabled?: boolean
      keep?: boolean
      run: () => void
    }
  | { kind: 'rule' }
  | { kind: 'heading'; label: string }
  /** Says what a key or a gesture does, where there is nothing to click. */
  | { kind: 'info'; label: string; hint: string }
  /** One of several, with a mark on the one that is on. The menu closes, unless `keep`. */
  | {
      kind: 'choice'
      label: string
      /** Tells the tests and the address which one it is. */
      id?: string
      active: boolean
      keep?: boolean
      run: () => void
    }
  /** Opens as another card beside the menu, and its lines can be menus too. */
  | { kind: 'menu'; label: string; hint?: string; items: MenuItem[] }
