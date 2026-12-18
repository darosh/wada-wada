// The examples are in the menu of the hexagon.
import { userEvent } from 'vite-plus/test/browser/context'

const click = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return userEvent.click(element)
}

/** Opens the menu if it is closed, and the menus on the way to a line of it, by their labels. */
export async function reveal(...path: string[]) {
  if (!document.querySelector('[data-menu]')) await click('[data-action="menu"]')
  for (const [i, label] of path.entries()) {
    const at = path.slice(0, i + 1).join('/')
    const row = document.querySelector<HTMLElement>(`[data-menu-path="${at}"]`)
    if (row && row.getAttribute('aria-expanded') === 'false') await userEvent.click(row)
    else if (!row && i < path.length - 1) throw new Error(`no menu ${label}`)
  }
}

/** Loads an example as a user would, and leaves the menu closed. */
export async function loadExample(name: string) {
  const folders = name.split('/').slice(0, -1)
  await reveal('Examples', ...folders)
  await click(`[data-example="${name}"]`)
}

/** The examples that the menu offers. */
export async function exampleNames() {
  await reveal('Examples')
  // the folders open one after the other, as deep as they go
  for (;;) {
    const closed = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-menu-path^="Examples/"][aria-expanded="false"]',
      ),
    ]
    if (!closed.length) break
    for (const row of closed) await userEvent.click(row)
  }
  const names = [...document.querySelectorAll<HTMLElement>('[data-example]')].map(
    (e) => e.dataset.example!,
  )
  await click('[data-action="menu"]')
  return names
}
